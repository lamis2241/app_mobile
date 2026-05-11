// utils/htmlDecode.ts
import he from "he";

export const decodeHtml = (text: string): string => {
  if (!text) return "";
  return he.decode(text);
};