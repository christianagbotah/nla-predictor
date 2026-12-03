import { resolve } from "node:path";
import { restoreE2eDevVars } from "./e2e-env";

export default async function globalTeardown() {
  restoreE2eDevVars(resolve("."));
}
