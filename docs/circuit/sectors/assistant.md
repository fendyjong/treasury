# Assistant

The AI agent: a household's own key for an outside AI service, the model, what was spent, and the chat.

## Rulings

- Each household has an OpenRouter account of its own: it enters its own key and pays its own bill. A household without a key has no assistant. (ruled 2026-12-24, #9)
- Any user of the household may enter or replace the key. Nobody can read it back, and the change is in the audit log. (ruled 2026-12-30, #9)
- The model and the provider do not keep the data and do not train on it. (ruled 2026-12-23, #9)
- The model is picked from OpenRouter's own current list of models that have a provider that keeps nothing. (ruled 2026-12-30, #9)
- Treasury shows what each user spent, to every user of the household. It sets no monthly limit. (ruled 2026-12-24 and 2026-12-30, #9, #48)
- Without a confirmation the assistant only searches and reads. (ruled 2026-12-30, #9, #49)
- A conversation with the assistant is kept sealed, for its user alone: no role and no grant opens it to anybody else, and it stays when access to what it speaks of is taken back. (ruled 2026-12-30, #9, #49)
- A document's number and notes are never sent to the model, unless they stand in a file the user picks for a question. (ruled 2026-12-30, #49, #51)
- Only the file the user picks for one question is sent to the model, with that question alone, and the assistant keeps none. (ruled 2026-12-30, #9, #51)
- A file is sent only to a model that reads its kind itself; OpenRouter is told to read a PDF with nothing else. (ruled 2026-12-30, #51)

## How it is built

- Every request to OpenRouter goes through `src/modules/assistant/openrouter.ts`, which limits it to endpoints that keep nothing and fails when there is none; it is never sent elsewhere. (#48)
- OpenRouter takes a provider's name for all of its variants and regions. An endpoint whose name also covers one that may keep prompts is therefore left out, like that one. (#48)
- A household's key is sealed with `SECRET_KEY` and never shown again; only its last four characters are. (#48)
- No test calls OpenRouter: a stand-in plays it, and CI needs no key. (#48)
- The assistant stores nothing in the books: a proposal lives in the user's conversation and becomes a record only through the ordinary form and its action. (#50)
- The assistant reads through the functions the pages use, as the signed-in user, and sends on only what the page would show. What a tool read is not kept and never sent a second time. (#49)
- A new tool of the assistant names, field by field, what it sends. (#49)
- `openrouter.ts` itself builds the part that carries a file and the field that limits how a PDF is read; a caller passes only the bytes. (#51)
- No function that a page waits for gives the opened key: `settingsOf` gives what is shown, and the opened key goes only to where a request to OpenRouter is made. (#76)
