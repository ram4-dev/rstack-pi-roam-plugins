# Changelog

## [0.4.1]
- Opening a session no longer runs the harnesses' commands on every machine: they are asked the first time, and after that when the picker or a harness's settings open.

## [0.4.0]
- The start screen's composer names the machine the session will work on, beside the access, and changes it before the first message. Another machine means a new scratch folder there; the place's default machine gives its default folder back.
- The composer's foot is on one line: Pi's computer icon and figures hung 6px below the model and the access.

## [0.3.0]
- The rail lists companies (Anthropic, OpenAI, Google, Radius…), each once. A harness's models go under their maker, and each row says what runs it: Pi, Claude Code, Codex…
- A Harness filter above the models narrows the rail and the list. A harness the session's machine can't use stays in the filter, with its status and why.
- The chosen model's button says what runs it.
- Each company's mark is its logo (the provider's own, whoever offers its models), or its initials where it has none: no two marks of the rail are alike. Pi's own providers keep their own mark.
- The rail lists Pi's companies first, those that come only through a harness next, and "Others" last. It scrolls, with the chosen company in view; the company under the pointer or the focus is named above the list, and on a phone the one browsed.
- Makers read from OpenCode's catalog: Amazon (Nova, Ergo), NVIDIA (Nemotron), StepFun, Longcat and Tencent added. Of its 136 models, 20 still fall in "Others".

## [0.2.0]
- The model picker is one card: providers and harnesses in a rail, models with search and favorites, thinking levels, Standard/Fast and the session's access. It replaces the two selects and the separate thinking menu.
- Access modes in the composer: Read only, Edit files and Full access, over Pi's own tool switches.
- Search looks in every provider at once.
