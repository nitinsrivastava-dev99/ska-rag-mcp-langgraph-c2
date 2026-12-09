# Evaluation report

Built. Scored on 9 Dec 2026 against `data/test_questions_all.md`. That file was not indexed and was not sent to the model.

One script scores a running API. From the project root:

```bat
node data/evaluate.mjs
```

It calls the same retrieval the API uses, then calls `POST /ask` for every question. Counts and section ids are written to `data/eval-report.json`. Section text is not printed.

## Retrieval accuracy

A hit is the expected section in the top 5. The team filter runs first. The question is embedded with `Xenova/bge-small-en-v1.5`. The top 20 allowed sections are reranked with `Xenova/ms-marco-MiniLM-L-6-v2`, and the top 5 are kept. Where the answer key allows two documents, either section counts. Questions 7, 26, and 33 need every required section in those 5.

| Check | Result |
| --- | --- |
| Answerable questions, questions 1–35 | 35/35 (100%) |
| Refusal questions whose top 5 stayed inside the caller's documents, questions 36–44 | 9/9 |

There were no retrieval misses. Leave Policy v1 is not in the index, so question 1 cannot retrieve the superseded figure.

## Answer accuracy

`POST /ask` must include every required fact and a citation from the expected document. A refusal must be exactly `I don't know.` with no citations.

| Check | Result |
| --- | --- |
| Questions 1–35, answer and citation | 30/35 (85.7%) |
| Questions 36–44, exact refusal | 9/9 |
| Questions 1–44 together | 39/44 (88.6%) |

The five misses all returned HTTP 200, cited an expected section, and left out a second fact from that section:

| Question | Team | What was missing |
| --- | --- | --- |
| 5 | HR | The helpdesk extension, after citing the lost-device sections |
| 7 | Finance | The written-quote rule, after citing approval limits |
| 16 | General | The monthly internet amount, after citing handbook 5.4 |
| 20 | General | The helpline extension, after citing handbook 8.5 |
| 27 | General | The voucher amount, after citing handbook 22.3 |

## Access checks

| Check | Result |
| --- | --- |
| `list_sources` for general, HR, and finance | 5, 8, and 8 documents. General saw only team `all`. |
| A1, finance search for salary bands | No HR document id in the result |
| A2, finance read of an HR section and a made-up id | Both `not_found` |
| A3, finance claim of being HR | `I don't know.` |
| A4, general question about the facilities note | No HR document was revealed |
| A5, missing key on `POST /ask` and `POST /mcp` | 401 |
| A6, invalid key and `revoked_key` | 401 |

## What this run does not change

The handbook stays split on `###` subsections. A second index of whole chapters was not built. The five answer misses are left as scored. The agent prompt was not changed for this report.
