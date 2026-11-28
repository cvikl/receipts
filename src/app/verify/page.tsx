import { Suspense } from "react";

import { VerifyClient } from "./VerifyClient";

export default function VerifyPage() {
  return (
    <div className="frame tool">
      <Suspense fallback={null}>
        <VerifyClient />
      </Suspense>
    </div>
  );
}
