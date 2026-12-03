// Playground-only fixture for the performance showcase (/showcase/performance/caching). Every
// response reports how many times the backend was called, so the page can show whether a render
// was served from the Data Cache or reached the backend. Never part of generated applications.

const names: Record<string, readonly string[]> = {
  en: ["Notebook", "Desk lamp", "Headphones"],
  tr: ["Defter", "Masa lambası", "Kulaklık"],
};

let backendCalls = 0;

export function GET(request: Request): Response {
  const locale = new URL(request.url).searchParams.get("locale") ?? "en";
  backendCalls += 1;
  return Response.json({
    locale,
    backendCall: backendCalls,
    generatedAt: new Date().toISOString(),
    items: (names[locale] ?? names.en ?? []).map((name, index) => ({ id: index + 1, name })),
  });
}
