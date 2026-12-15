// runecheck <tx hex> <spk hex> <value> <height> [<spk hex> <value> ...]
// One (spk, value) pair per input, in order. Prints what the reference `ordinals` crate and Bitcoin's
// consensus library make of the transaction.
use bitcoin::{consensus::deserialize, Network, Transaction};
use ordinals::{Artifact, Height, Rune, Runestone};
use serde_json::json;

fn unhex(s: &str) -> Vec<u8> { (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect() }

fn main() {
  let a: Vec<String> = std::env::args().skip(1).collect();
  let raw = unhex(&a[0]);
  let height: u32 = a[3].parse().unwrap();
  let mut prev: Vec<(Vec<u8>, u64)> = vec![(unhex(&a[1]), a[2].parse().unwrap())];
  let mut i = 4;
  while i + 1 < a.len() { prev.push((unhex(&a[i]), a[i + 1].parse().unwrap())); i += 2; }
  let tx: Transaction = deserialize(&raw).unwrap();

  let utxos: Vec<bitcoinconsensus::Utxo> = prev.iter().map(|(s, v)| bitcoinconsensus::Utxo { script_pubkey: s.as_ptr(), script_pubkey_len: s.len() as u32, value: *v as i64 }).collect();
  let mut consensus = String::from("ok");
  if prev.len() != tx.input.len() { consensus = format!("expected {} spent outputs, got {}", tx.input.len(), prev.len()); }
  else { for (n, (spk, value)) in prev.iter().enumerate() {
    if let Err(e) = bitcoinconsensus::verify(spk, *value, &raw, Some(&utxos), n) { consensus = format!("input {n}: {e:?}"); break; } } }

  let art = Runestone::decipher(&tx);
  let (kind, body) = match &art { None => ("none", json!(null)), Some(Artifact::Runestone(r)) => ("runestone", serde_json::to_value(r).unwrap()), Some(Artifact::Cenotaph(c)) => ("cenotaph", serde_json::to_value(c).unwrap()) };
  let rune = match &art { Some(Artifact::Runestone(r)) => r.etching.and_then(|e| e.rune), _ => None };
  // the name commitment, as a data push in any input's tapscript
  let mut committed = false;
  if let Some(r) = rune { let want = r.commitment();
    for inp in &tx.input { if let Some(ts) = inp.witness.tapscript() { for ins in ts.instructions().flatten() { if let Some(p) = ins.push_bytes() { if p.as_bytes() == want.as_slice() { committed = true; } } } } } }
  let out_total: u64 = tx.output.iter().map(|o| o.value.to_sat()).sum();
  let in_total: u64 = prev.iter().map(|p| p.1).sum();
  println!("{}", json!({
    "consensus": consensus, "artifact": kind, "runestone": body, "rune": rune.map(|r| r.to_string()), "commitment": committed,
    "minimum_now": Rune::minimum_at_height(Network::Bitcoin, Height(height)).to_string(),
    "outputs": tx.output.iter().map(|o| json!({ "value": o.value.to_sat(), "op_return": o.script_pubkey.is_op_return(), "spk": o.script_pubkey.to_hex_string() })).collect::<Vec<_>>(),
    "vsize": tx.vsize(), "fee": in_total as i64 - out_total as i64,
  }));
}
