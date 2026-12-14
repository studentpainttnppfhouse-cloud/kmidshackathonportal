import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crc16, judgeSlipQr, parseSlipQr, parseTlv } from "../src/lib/competition/slip-qr-core";

/** Builds a slip QR string the way Thai bank apps do. */
function slipQr(bank: string, ref: string): string {
  const tlv = (tag: string, v: string) => tag + String(v.length).padStart(2, "0") + v;
  const body = tlv("00", tlv("00", "000001") + tlv("01", bank) + tlv("02", ref)) + tlv("51", "TH") + "9104";
  return body + crc16(body);
}

const claim = { reference: "", amount: "599", fee: "599" };

test("crc16 is CRC-16/CCITT-FALSE", () => {
  assert.equal(crc16("123456789"), "29B1");
});

test("parseTlv rejects lengths that do not add up", () => {
  assert.equal(parseTlv("0005abc"), null);
  assert.deepEqual([...parseTlv("0003abc5102TH")!.entries()], [["00", "abc"], ["51", "TH"]]);
});

test("a real-format slip QR is valid and names bank and reference", () => {
  const qr = parseSlipQr(slipQr("014", "2026121412345678ABCD"));
  assert.equal(qr.slipFormat, true);
  assert.equal(qr.checksumOk, true);
  assert.equal(qr.bankName, "Siam Commercial Bank");
  assert.equal(qr.transRef, "2026121412345678ABCD");
  assert.equal(judgeSlipQr([slipQr("014", "2026121412345678ABCD")], claim).verdict, "valid");
});

test("an edited reference breaks the checksum", () => {
  const good = slipQr("004", "015348123456ABCDEFGH");
  const edited = good.replace("ABCDEFGH", "ABCDEFGX");
  const out = judgeSlipQr([edited], claim);
  assert.equal(out.verdict, "bad_checksum");
});

test("no QR, a PromptPay pay-to QR, and a link are flagged", () => {
  assert.equal(judgeSlipQr([], claim).verdict, "no_qr");
  const promptPay = "00020101021129370016A000000677010111011300660000000005802TH53037646304";
  assert.equal(judgeSlipQr([promptPay + crc16(promptPay)], claim).verdict, "not_slip_qr");
  assert.equal(judgeSlipQr(["https://example.com"], claim).verdict, "not_slip_qr");
});

test("typed reference and amount are compared", () => {
  const qr = slipQr("002", "20261214ABCDEF123456");
  assert.equal(judgeSlipQr([qr], { ...claim, reference: "ABCDEF123456" }).referenceMatches, true);
  const wrong = judgeSlipQr([qr], { reference: "99999999", amount: "500", fee: "599" });
  assert.equal(wrong.referenceMatches, false);
  assert.equal(wrong.amountMatches, false);
  assert.equal(wrong.verdict, "valid");
  assert.equal(wrong.notes.length, 2);
});

test("the QR check never writes payment status", () => {
  const src = readFileSync(new URL("../src/lib/competition/slip-qr.ts", import.meta.url), "utf8");
  assert.doesNotMatch(src, /paymentStatus|\.update\(|\.upsert\(|\.create\(/);
});
