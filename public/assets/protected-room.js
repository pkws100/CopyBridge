import { sessionRequest } from "./api.js?v=14";
import { context, keyPair, newInviteSecret, publicHex } from "./protected-crypto.js?v=16";

const point = /^04[0-9a-f]{128}$/;
const proof = /^[0-9a-f]{64}$/;

export async function prepareProtection(role, secret = newInviteSecret()) {
  const keys = await keyPair();
  return { role, secret, publicKey: await publicHex(keys.publicKey), privateKey: keys.privateKey };
}

export function protectedRequest(current, path, method = "GET", data) {
  const options = method === "GET" ? undefined : { signal: AbortSignal.timeout(6000) };
  return sessionRequest(current, path, method, data, options);
}

export async function verifyProtectedRoom(current, state, isCurrent) {
  const local = current.protection;
  const { hostKey, guestKey, handshakeDeadline, peerAuth, peerConfirm } = state;
  if (!["PENDING", "ACTIVE"].includes(state.state) || state.deadline !== current.deadline ||
      !Number.isSafeInteger(handshakeDeadline) || handshakeDeadline > current.deadline ||
      (state.state === "PENDING" && Date.now() >= handshakeDeadline * 1000) ||
      !point.test(hostKey) || !point.test(guestKey) ||
      (local.role === "host" ? hostKey : guestKey) !== local.publicKey ||
      (peerAuth !== null && !proof.test(peerAuth)) ||
      (peerConfirm !== null && (!proof.test(peerConfirm) || !peerAuth))) throw Error();

  if (!local.crypto) {
    local.transcript = { hostKey, guestKey, handshakeDeadline };
    local.crypto = await context(current.id, hostKey, guestKey, local.role, local.privateKey, local.secret);
    delete local.privateKey;
    delete local.secret;
  }
  const transcript = local.transcript;
  if (transcript.hostKey !== hostKey || transcript.guestKey !== guestKey ||
      transcript.handshakeDeadline !== handshakeDeadline ||
      (local.peerAuth && local.peerAuth !== peerAuth) ||
      (local.peerConfirm && local.peerConfirm !== peerConfirm) ||
      (current.paired && state.state !== "ACTIVE")) throw Error();

  if (!local.peerAuth && peerAuth) {
    if (!await local.crypto.verifyAuth(peerAuth)) throw Error();
    local.peerAuth = peerAuth;
  }
  if (!local.peerConfirm && peerConfirm) {
    if (!await local.crypto.verifyConfirm(peerConfirm)) throw Error();
    local.peerConfirm = peerConfirm;
  }

  if (state.state === "ACTIVE") {
    if (!local.authSent || !local.confirmSent || !local.peerAuth || !local.peerConfirm) throw Error();
    return true;
  }
  if (!local.authSent) {
    const auth = await local.crypto.auth();
    if (!isCurrent()) return false;
    await protectedRequest(current, "/handshake", "POST", { auth });
    local.authSent = true;
  }
  if (local.peerAuth && !local.confirmSent) {
    const confirm = await local.crypto.confirm();
    if (!isCurrent()) return false;
    await protectedRequest(current, "/handshake", "POST", { confirm });
    local.confirmSent = true;
  }
  return false;
}
