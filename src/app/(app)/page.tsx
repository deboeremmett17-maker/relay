import { Suspense } from "react";
import { Composer } from "@/components/composer/composer";

export default function PublishPage() {
  return (
    <Suspense>
      <Composer />
    </Suspense>
  );
}
