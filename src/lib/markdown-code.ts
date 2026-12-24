const CODE_SPAN_OR_FENCE_PATTERN =
  /(^|\n)([ \t]*)(`{3,}|~{3,})[^\n]*\n(?:[\s\S]*?\n)?[ \t]*\3[ \t]*(?=\n|$)|(^|\n)([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*$|(`+)[^\n]+?\7/g;

export function transformOutsideCode(markdown: string, transform: (segment: string) => string): string {
  const placeholders: string[] = [];
  const masked = markdown.replace(CODE_SPAN_OR_FENCE_PATTERN, (match) => {
    const token = `\uE000NOTOPRESS_CODE_${placeholders.length}\uE001`;
    placeholders.push(match);
    return token;
  });
  const transformed = transform(masked);
  return transformed.replace(/\uE000NOTOPRESS_CODE_(\d+)\uE001/g, (_match, index) => placeholders[Number(index)] ?? "");
}

export function stripMarkdownCode(markdown: string): string {
  return markdown.replace(CODE_SPAN_OR_FENCE_PATTERN, "");
}
