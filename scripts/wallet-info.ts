/** Prints the DEVNET-ONLY demo wallet address and balance, and whether the program is deployed. */
import { chainStatus } from "../src/lib/server/chain";

chainStatus().then((s) => {
  console.log(JSON.stringify(s, null, 2));
  if (!s.balanceSol) {
    console.log(`\nFund this DEVNET address with test SOL at https://faucet.solana.com (choose devnet): ${s.authority}`);
  }
});
