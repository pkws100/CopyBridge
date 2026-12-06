async vector => {
  const profile = await import("/protected-crypto.js");
  function assert(condition, message) {
    if (!condition) throw Error(message);
  }
  async function rejects(action, message) {
    let rejected = false;
    try {
      await action();
    } catch {
      rejected = true;
    }
    assert(rejected, message);
  }

  const toB64 = data => btoa(String.fromCharCode(...data)).replaceAll("+", "-")
    .replaceAll("/", "_").replaceAll("=", "");
  const fromHex = value => Uint8Array.from(value.match(/../g), pair => parseInt(pair, 16));
  const ec = { name: "ECDH", namedCurve: "P-256" };
  const roles = ["host", "guest"];
  const fixedKeys = {};
  for (const [index, role] of roles.entries()) {
    const point = fromHex(vector[role]);
    const scalar = new Uint8Array(32);
    scalar[31] = index + 1;
    fixedKeys[role] = await crypto.subtle.importKey("jwk", {
      kty: "EC", crv: "P-256", x: toB64(point.slice(1, 33)), y: toB64(point.slice(33)), d: toB64(scalar),
    }, ec, false, ["deriveBits"]);
  }

  const fixture = (role, invitation = vector.invite) => profile.context(
    vector.id, vector.host, vector.guest, role, fixedKeys[role], invitation,
  );
  const { host: hostVector, guest: guestVector } = vector.messages;
  const host = await fixture("host");
  const guest = await fixture("guest");
  await rejects(() => host.confirm(), "Confirmation without peer authentication");
  await rejects(() => host.seal(1, "early transfer"), "Encryption before any proof");
  assert(await host.auth() === hostVector.auth, "Host QR proof disagrees with OpenSSL");
  assert(await guest.auth() === guestVector.auth, "Guest QR proof disagrees with OpenSSL");
  assert(!await host.verifyAuth(null), "Missing QR proof accepted");
  assert(!await host.verifyAuth(hostVector.auth), "Reflected QR proof accepted");
  assert(!await host.verifyAuth("00".repeat(32)), "Wrong QR proof accepted");
  assert(await host.verifyAuth(guestVector.auth), "Independent guest QR proof rejected");
  assert(await guest.verifyAuth(hostVector.auth), "Independent host QR proof rejected");
  await rejects(() => host.seal(1, "early transfer"), "QR proof alone enabled encryption");
  assert(await host.confirm() === hostVector.confirm, "Host confirmation disagrees with OpenSSL");
  assert(await guest.confirm() === guestVector.confirm, "Guest confirmation disagrees with OpenSSL");
  assert(!await host.verifyConfirm(hostVector.confirm), "Reflected confirmation accepted");
  assert(!await host.verifyConfirm(guestVector.auth), "Role authentication accepted as key confirmation");
  assert(await host.verifyConfirm(guestVector.confirm), "Independent guest confirmation rejected");
  assert(await guest.verifyConfirm(hostVector.confirm), "Independent host confirmation rejected");

  for (const [index, sample] of hostVector.texts.entries()) {
    const sequence = index + 1;
    const other = guestVector.texts[index];
    assert(await host.seal(sequence, sample.text) === sample.ciphertext, "Host ciphertext differs");
    assert(await guest.seal(sequence, other.text) === other.ciphertext, "Guest ciphertext differs");
    assert(await host.open(sequence, other.ciphertext) === other.text, "Host received altered text");
    assert(await guest.open(sequence, sample.ciphertext) === sample.text, "Guest received altered text");
  }
  await rejects(() => host.seal(2, "message"), "Reused sending nonce");
  await rejects(() => host.open(2, guestVector.texts[1].ciphertext), "Replayed envelope accepted");

  async function readyHost() {
    const current = await fixture("host");
    assert(await current.verifyAuth(guestVector.auth), "Fixture QR proof failed");
    await current.confirm();
    assert(await current.verifyConfirm(guestVector.confirm), "Fixture confirmation failed");
    return current;
  }
  const wrongRole = await readyHost();
  await rejects(() => wrongRole.open(1, hostVector.texts[0].ciphertext), "Wrong direction accepted");
  const wrongSequence = await readyHost();
  await rejects(() => wrongSequence.open(1, guestVector.texts[1].ciphertext), "Wrong sequence accepted");
  const badCiphertext = await readyHost();
  const original = guestVector.texts[0].ciphertext;
  const changed = (original[0] === "A" ? "B" : "A") + original.slice(1);
  await rejects(() => badCiphertext.open(1, changed), "Tampered ciphertext accepted");
  const noncanonical = await readyHost();
  await rejects(() => noncanonical.open(1, original + "="), "Padded wire ciphertext accepted");
  const wrongInvitation = await fixture("host", "ff".repeat(32));
  assert(!await wrongInvitation.verifyAuth(guestVector.auth), "Independent invitation secret ignored");
  await rejects(() => profile.context(
    vector.id, vector.host, "04" + "00".repeat(64), "host", fixedKeys.host, vector.invite,
  ), "Invalid public-key point accepted");
  await rejects(() => profile.context(
    vector.id, vector.host, vector.host, "host", fixedKeys.host, vector.invite,
  ), "Identical public keys accepted");

  const newHost = await profile.keyPair();
  const newGuest = await profile.keyPair();
  const newSecret = profile.newInviteSecret();
  assert(/^[0-9a-f]{64}$/.test(newSecret) && newSecret !== profile.newInviteSecret(), "Invalid invitation secret");
  assert(!newHost.privateKey.extractable, "Generated private key is exportable");
  const publicKeys = await Promise.all([newHost.publicKey, newGuest.publicKey].map(profile.publicHex));
  assert(publicKeys.every(key => /^04[0-9a-f]{128}$/.test(key)), "Public keys are not SEC1 P-256");
  const sender = await profile.context(vector.id, ...publicKeys, "host", newHost.privateKey, newSecret);
  const receiver = await profile.context(vector.id, ...publicKeys, "guest", newGuest.privateKey, newSecret);
  assert(await sender.verifyAuth(await receiver.auth()), "Generated guest authentication failed");
  assert(await receiver.verifyAuth(await sender.auth()), "Generated host authentication failed");
  const senderConfirm = await sender.confirm();
  const receiverConfirm = await receiver.confirm();
  assert(await sender.verifyConfirm(receiverConfirm), "Generated guest confirmation failed");
  assert(await receiver.verifyConfirm(senderConfirm), "Generated host confirmation failed");
  await rejects(() => sender.seal(1, "é".repeat(4097)), "UTF-8 length limit ignored");
  await rejects(() => sender.seal(1, ""), "An empty protected text was accepted");
  const maxText = "é".repeat(4096);
  const maxCiphertext = await sender.seal(1, maxText);
  assert(maxCiphertext.length === 10944, "GCM wire envelope exceeds its limit");
  assert(await receiver.open(1, maxCiphertext) === maxText, "Maximum text changed after decryption");
}
