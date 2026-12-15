# Daily Diet model benchmark

Both models received the same 10 randomly generated profiles and the same JSON schema. Each profile was tested once per model, with no retries. Qwen ran locally on the M1 GPU.

| Model | Requests | Valid JSON | Schema passes | Schema failures | Median latency | Estimated API cost |
|---|---:|---:|---:|---:|---:|---:|
| Gemini 3.1 Flash-Lite | 10 | 10/10 | 10/10 | 0 | 3.22 s | $0.011959 |
| Qwen3 0.6B (local) | 10 | 10/10 | 10/10 | 0 | 5.47 s | $0.00 |

## Per-run latency and cost

| Run | Gemini latency | Gemini estimated cost | Qwen latency | Qwen API cost |
|---:|---:|---:|---:|---:|
| 1 | 3.77 s | $0.001229 | 7.57 s | $0.00 |
| 2 | 3.14 s | $0.001229 | 5.47 s | $0.00 |
| 3 | 7.49 s | $0.001271 | 5.40 s | $0.00 |
| 4 | 3.19 s | $0.001271 | 5.44 s | $0.00 |
| 5 | 3.01 s | $0.001156 | 4.95 s | $0.00 |
| 6 | 8.19 s | $0.001225 | 5.49 s | $0.00 |
| 7 | 2.78 s | $0.001160 | 5.18 s | $0.00 |
| 8 | 4.51 s | $0.001228 | 5.69 s | $0.00 |
| 9 | 3.24 s | $0.001289 | 5.47 s | $0.00 |
| 10 | 2.47 s | $0.000899 | 5.54 s | $0.00 |

Gemini estimates use the reported token counts and standard paid rates. An eligible free-tier project within quota pays $0. Qwen ran locally with $0 in API charges. [Gemini 3.1 Flash-Lite pricing](https://aistudio.google.com/docs/pricing#gemini-3.1-flash-lite)
