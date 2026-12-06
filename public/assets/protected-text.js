const normalized = text => text.replace(/\r\n?/g, "\n");

export function rawOffset(text, offset) {
  let raw = 0;
  while (offset > 0 && raw < text.length) {
    raw += text[raw] === "\r" && text[raw + 1] === "\n" ? 2 : 1;
    offset--;
  }
  return raw;
}

export function pastedDraft(text, field, pasted) {
  if (normalized(text) !== field.value) text = field.value;
  const start = rawOffset(text, field.selectionStart);
  const end = rawOffset(text, field.selectionEnd);
  return text.slice(0, start) + pasted + text.slice(end);
}

// Keep the original line endings in the portions of the textarea the user did not edit.
export function editedDraft(text, value) {
  const before = normalized(text);
  let start = 0, end = 0;
  while (start < before.length && start < value.length && before[start] === value[start]) start++;
  while (end < before.length - start && end < value.length - start &&
      before[before.length - 1 - end] === value[value.length - 1 - end]) end++;
  return text.slice(0, rawOffset(text, start)) + value.slice(start, value.length - end) +
    text.slice(rawOffset(text, before.length - end));
}
