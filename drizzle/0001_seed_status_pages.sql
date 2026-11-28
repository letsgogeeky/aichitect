-- Status pages polled by the sync-incidents cron. Carried over from the
-- Supabase-era seeds, including which ones were disabled (their URLs stopped
-- returning the Atlassian Statuspage JSON the cron parses).
INSERT INTO tool_status_page (tool_id, url, enabled) VALUES
  ('openai-api',     'https://status.openai.com',     1),
  ('anthropic-api',  'https://status.anthropic.com',  1),
  ('groq',           'https://groqstatus.com',        1),
  ('cohere-api',     'https://status.cohere.com',     1),
  ('pinecone',       'https://status.pinecone.io',    1),
  ('mistral-api',    'https://status.mistral.ai',     0),
  ('perplexity-api', 'https://status.perplexity.com', 0),
  ('weaviate',       'https://status.weaviate.io',    0),
  ('replicate',      'https://status.replicate.com',  0);
