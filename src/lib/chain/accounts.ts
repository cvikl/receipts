// Decoders for the four account kinds a claim can be settled from. Written by hand, byte by
// byte, so each line can be explained, and so the on-chain verifier program can mirror them.
import { PublicKey } from "@solana/web3.js";

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const METAPLEX_PROGRAM = "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s";
export const UPGRADEABLE_LOADER = "BPFLoaderUpgradeab1e11111111111111111111111";
export const LEGACY_LOADERS = ["BPFLoader2111111111111111111111111111111111", "BPFLoader1111111111111111111111111111111111"];
export const LOADER_V4 = "LoaderV411111111111111111111111111111111111";

const ZERO = Buffer.alloc(32);

function key(buf: Buffer, offset: number): string {
  return new PublicKey(buf.subarray(offset, offset + 32)).toBase58();
}

/** A 32-byte field where all zeroes means "none". */
function optionalKey(buf: Buffer, offset: number): string | null {
  const slice = buf.subarray(offset, offset + 32);
  return slice.equals(ZERO) ? null : new PublicKey(slice).toBase58();
}

/** SPL COption<Pubkey>: 4-byte tag (0 none, 1 some) then 32 bytes. */
function coptionKey(buf: Buffer, offset: number): string | null {
  return buf.readUInt32LE(offset) === 1 ? key(buf, offset + 4) : null;
}

export type TransferFee = {
  /** Fee in force at the epoch of the read, in basis points (100 = 1%). */
  bps: number;
  maxFee: bigint;
  olderBps: number;
  newerBps: number;
  newerEpoch: number;
  /** The key that can change the fee. Null means the fee can never change. */
  configAuthority: string | null;
  withdrawAuthority: string | null;
};

export type TokenMetadataExt = { updateAuthority: string | null; name: string; symbol: string; uri: string };

export type MintFacts = {
  address: string;
  tokenProgram: "token" | "token-2022";
  mintAuthority: string | null;
  supply: bigint;
  decimals: number;
  freezeAuthority: string | null;
  /** Token-2022 only. Absent keys mean the extension is not on the mint. */
  transferFee?: TransferFee;
  permanentDelegate?: string | null;
  transferHookProgram?: string | null;
  defaultFrozen?: boolean;
  tokenMetadata?: TokenMetadataExt;
  extensionTypes: number[];
};

const MINT_BASE = 82;
const ACCOUNT_TYPE_OFFSET = 165;

export function isMintAccount(owner: string, data: Buffer): boolean {
  if (owner === TOKEN_PROGRAM) return data.length === MINT_BASE && data[45] === 1;
  if (owner === TOKEN_2022_PROGRAM) {
    if (data.length === MINT_BASE) return data[45] === 1;
    return data.length > ACCOUNT_TYPE_OFFSET && data[ACCOUNT_TYPE_OFFSET] === 1 && data[45] === 1;
  }
  return false;
}

function readString(buf: Buffer, offset: number): { value: string; next: number } {
  const len = buf.readUInt32LE(offset);
  const end = offset + 4 + len;
  if (len > 4096 || end > buf.length) throw new Error("string runs past the account data");
  return { value: buf.subarray(offset + 4, end).toString("utf8").replace(/\0+$/g, "").trim(), next: end };
}

export function decodeMint(address: string, owner: string, data: Buffer, epoch: number): MintFacts {
  if (!isMintAccount(owner, data)) throw new Error("not a token mint account");
  const facts: MintFacts = {
    address,
    tokenProgram: owner === TOKEN_2022_PROGRAM ? "token-2022" : "token",
    mintAuthority: coptionKey(data, 0),
    supply: data.readBigUInt64LE(36),
    decimals: data[44],
    freezeAuthority: coptionKey(data, 46),
    extensionTypes: [],
  };
  if (facts.tokenProgram === "token" || data.length <= ACCOUNT_TYPE_OFFSET + 1) return facts;

  // Token-2022 extensions: type u16, length u16, value, repeated until the data ends or type 0.
  let at = ACCOUNT_TYPE_OFFSET + 1;
  while (at + 4 <= data.length) {
    const type = data.readUInt16LE(at);
    const len = data.readUInt16LE(at + 2);
    const start = at + 4;
    if (type === 0 || start + len > data.length) break;
    const v = data.subarray(start, start + len);
    facts.extensionTypes.push(type);
    if (type === 1 && len >= 108) {
      const olderBps = v.readUInt16LE(88);
      const newerEpoch = Number(v.readBigUInt64LE(90));
      const newerMax = v.readBigUInt64LE(98);
      const newerBps = v.readUInt16LE(106);
      const useNewer = epoch >= newerEpoch;
      facts.transferFee = {
        bps: useNewer ? newerBps : olderBps,
        maxFee: useNewer ? newerMax : v.readBigUInt64LE(80),
        olderBps,
        newerBps,
        newerEpoch,
        configAuthority: optionalKey(v, 0),
        withdrawAuthority: optionalKey(v, 32),
      };
    } else if (type === 6 && len >= 1) {
      facts.defaultFrozen = v[0] === 2;
    } else if (type === 12 && len >= 32) {
      facts.permanentDelegate = optionalKey(v, 0);
    } else if (type === 14 && len >= 64) {
      facts.transferHookProgram = optionalKey(v, 32);
    } else if (type === 19 && len >= 64) {
      try {
        const name = readString(v, 64);
        const symbol = readString(v, name.next);
        const uri = readString(v, symbol.next);
        facts.tokenMetadata = { updateAuthority: optionalKey(v, 0), name: name.value, symbol: symbol.value, uri: uri.value };
      } catch {
        facts.tokenMetadata = { updateAuthority: optionalKey(v, 0), name: "", symbol: "", uri: "" };
      }
    }
    at = start + len;
  }
  return facts;
}

export type MetaplexFacts = {
  address: string;
  updateAuthority: string;
  mint: string;
  name: string;
  symbol: string;
  uri: string;
  isMutable: boolean;
};

export function metaplexAddress(mint: string): string {
  const program = new PublicKey(METAPLEX_PROGRAM);
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("metadata"), program.toBuffer(), new PublicKey(mint).toBuffer()],
    program,
  );
  return pda.toBase58();
}

export function decodeMetaplex(address: string, owner: string, data: Buffer): MetaplexFacts | null {
  if (owner !== METAPLEX_PROGRAM || data.length < 70 || data[0] !== 4) return null;
  const name = readString(data, 65);
  const symbol = readString(data, name.next);
  const uri = readString(data, symbol.next);
  let at = uri.next + 2; // seller fee basis points
  if (data[at] === 1) {
    const creators = data.readUInt32LE(at + 1);
    at += 5 + creators * 34;
  } else {
    at += 1;
  }
  at += 1; // primary sale happened
  return {
    address,
    updateAuthority: key(data, 1),
    mint: key(data, 33),
    name: name.value,
    symbol: symbol.value,
    uri: uri.value,
    isMutable: data[at] === 1,
  };
}

export type ProgramFacts = {
  address: string;
  /** "upgradeable": deployed with the upgradeable loader. "fixed": a loader with no upgrades. */
  loader: "upgradeable" | "fixed" | "loader-v4" | "unknown";
  programData: string | null;
  /** Null with loader "upgradeable" means the authority was removed: the code can never change. */
  upgradeAuthority: string | null;
  lastDeploySlot: number | null;
};

/** Step 1: the program account tells which loader owns it and where its ProgramData lives. */
export function decodeProgram(address: string, owner: string, executable: boolean, data: Buffer): ProgramFacts | null {
  if (!executable) return null;
  if (LEGACY_LOADERS.includes(owner)) return { address, loader: "fixed", programData: null, upgradeAuthority: null, lastDeploySlot: null };
  if (owner === LOADER_V4) return { address, loader: "loader-v4", programData: null, upgradeAuthority: null, lastDeploySlot: null };
  if (owner === UPGRADEABLE_LOADER && data.length >= 36 && data.readUInt32LE(0) === 2) {
    return { address, loader: "upgradeable", programData: key(data, 4), upgradeAuthority: null, lastDeploySlot: null };
  }
  return { address, loader: "unknown", programData: null, upgradeAuthority: null, lastDeploySlot: null };
}

/** Step 2: the ProgramData account holds the upgrade authority. */
export function applyProgramData(program: ProgramFacts, owner: string, data: Buffer): ProgramFacts {
  if (owner !== UPGRADEABLE_LOADER || data.length < 45 || data.readUInt32LE(0) !== 3) return { ...program, loader: "unknown" };
  return {
    ...program,
    lastDeploySlot: Number(data.readBigUInt64LE(4)),
    upgradeAuthority: data[12] === 1 ? key(data, 13) : null,
  };
}
