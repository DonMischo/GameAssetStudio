import { describe, expect, it } from "vitest";
import { md5 } from "@/shared/md5";

const t = (s: string) => md5(new TextEncoder().encode(s));
describe("md5", () => {
  it("Prüfwerte aus RFC 1321", () => {
    expect(t("")).toBe("d41d8cd98f00b204e9800998ecf8427e");
    expect(t("abc")).toBe("900150983cd24fb0d6963f7d28e17f72");
    expect(t("message digest")).toBe("f96b697d7cb7938d525a2f31aaf161d0");
    expect(t("12345678901234567890123456789012345678901234567890123456789012345678901234567890")).toBe("57edf4a22be3c955ac49da2e2107b67a");
  });
});
