// OpenAI's domain check (web only): the code from its plugin dashboard, served
// back as plain text to show this domain is ours. Read on each request; unset,
// there is nothing to show.
export const loader = () => {
  const code = process.env.OPENAI_APPS_CHALLENGE?.trim();
  if (!code) return new Response(null, { status: 404 });
  return new Response(code, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
};
