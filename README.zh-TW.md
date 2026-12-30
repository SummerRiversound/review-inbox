# Review Inbox

[![validates](https://raw.githubusercontent.com/karanb192/awesome-claude-code-mods/main/badges/SummerRiversound--review-inbox--review-inbox-validates.svg)](https://mods.aidojo.si/#SummerRiversound--review-inbox--review-inbox) [![Mentioned in Awesome Claude Code](https://awesome.re/mentioned-badge.svg)](https://github.com/hesreallyhim/awesome-claude-code)

[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | **繁體中文** | [Español](README.es.md) | [Português](README.pt-BR.md) | [Deutsch](README.de.md) | [Français](README.fr.md)

一個 [Claude Code](https://claude.com/claude-code) mod，讓你寫程式時也能隨時掌握 GitHub 上的工作：等待你審查的 pull request（開啟前就先用淺白的文字摘要好；開啟自動審查時，還會替你審查並保留為待送出審查）、你自己開啟中的 PR 與它們收到的審查，以及牽涉到你的議題。

![輸入框上方的資訊列，接著是收件匣的三個分頁：待審查、我的工作和瀏覽](docs/images/en/overview.gif)

## 快速開始

登入 [GitHub CLI](https://cli.github.com/)（`gh auth login`）後，在 Claude Code 工作階段的提示列輸入：

```text
/plugin marketplace add https://github.com/SummerRiversound/review-inbox.git
/plugin install review-inbox@review-inbox
/review-inbox
```

最後一行會打開收件匣。選項與更新方式請參閱[安裝](#安裝)。

- **輸入框上方的資訊列** — 一行文字，只計算需要你處理的項目：等待你審查的 PR，以及你的 PR 中待處理的項目。指派給你或提及你的議題只在收件匣顯示，以免這一行太長。顏色代表最久的審查請求已等待多久（3 天起為黃色，14 天起為紅色）。按 `開啟` 會開啟收件匣。 數字減少時會短暫變成綠色。 開啟自動審查時，代你送出的審查留在收件匣期間，數字後面會顯示 `已自動審查 N`。 自動審查等待或執行期間，下面一行會顯示該 PR 及其進度（與卡片上的文字相同），以及後面還有幾個在等待；執行時行首的載入圖示會轉動。
- **審查收件匣** — `/review-inbox`，共有三個分頁：待審查；我的工作，包含您的 PR 以及指派給您或提及您的議題；瀏覽，包含已儲存的搜尋和 GitHub 通知。待審查和我的工作上的數字是卡片數量，瀏覽上的數字是未讀通知數量。
- **通知** — 你工作時有新動態，就會跳出一則簡短的通知。

介面和摘要支援九種語言，請參閱[語言](#語言)。

## Paseo 外掛

同一個收件匣也可以作為 [Paseo](https://paseo.sh) 外掛使用：代理旁邊的面板、獨立畫面上的審查工作台，以及在簽出你拉取請求分支的工作區上顯示該拉取請求的審查狀態。

![Paseo 中的審查收件匣：包含分組、列表與所選請求的審查工作台](paseo/assets/card.png)

```sh
paseo plugin add summerriversound/review-inbox
```

需要 Paseo 0.17.5 或更新版本，並在執行 Paseo 常駐程式的機器上登入 `gh`；摘要使用該機器上的 `claude` 指令。面板、工作台與設定同樣支援這九種語言。它讀取、寫入與傳送哪些內容，請見[外掛概覽](paseo/OVERVIEW.md)。

自動開始的自動審查只讀取。當變更影響了只有執行才能確認的行為時，審查者會一次請求執行所需的全部檢查（測試、使用者看到的內容有變化時在瀏覽器中開啟的應用程式，以及儲存庫文件列出的指令），而不是猜測，期間不會發布任何內容。請求會留在「待審查」頂端的「權限請求」中，附帶 pull request 的提交、作者（團隊外會標出）和審查者自己的原話。允許後，該審查僅針對這個提交用所有工具繼續；拒絕後，它不執行任何東西就完成。清單下方的「全部允許」在確認一次後全部允許，「全部拒絕」直接全部拒絕。

在外掛設定中設定「自動審查時段」後（預設隨時），審查只在這些時間自動開始，以執行 Paseo 的電腦的時鐘為準。可以按星期和時間新增任意多個時段，也可以寫 cron 運算式：分鐘是數字時（如 `0 9,14 * * 1-5`），在那一刻集中審查正在等待的請求；分鐘以 `*` 開頭時（如 `* 9-17 * * 1-5`），在那些小時內持續審查。輸入時，設定中會顯示接下來的開始時間。其他時間請求會等待，卡片上會寫明何時開始；已在執行的審查會繼續，你從卡片上發起的審查會立即開始。在 `set_auto_review_setting` 工具中它叫 `hours`，例如 `mon-fri 09:30-18:00; sat 10:00-12:00`、`0 9,14 * * 1-5` 或 `always`。

在外掛設定中開啟「分視角審查者」後（預設關閉），超過 50 個檔案或 2,000 行變更的 pull request 除第一位審查者外還會多三位審查者，各自只找一類錯誤：使用者可見部分（訊息與文案，空白、載入和錯誤狀態，版面與溢出）、安全與權限（權限檢查、資料列篩選、機密、注入、信任邊界）、邊界與失敗情形（邊界值、空值、部分失敗、重試、競態、已儲存的值）。他們用同一模型同時執行，只讀取；失敗的審查者會被略過。他們的發現會併入第一位審查者的發現，多位審查者在同一行提出的相同發現只保留一條，每條末尾註明是哪個視角發現的；儲存審查之前，二次檢查會複核全部發現。較小的 pull request 照舊審查。在 `set_auto_review_setting` 工具中它叫 `lenses`。

## 系統需求

- Claude Code 2.1.287 或更新版本，也就是最早支援 mod（function-hook 外掛）的版本。已在 2.1.334 上測試。mod 目前仍處於搶先體驗（early access）階段，API 可能在不同版本之間變更。
- [GitHub CLI](https://cli.github.com/)（`gh`）必須在你的 `PATH` 中，並已登入（`gh auth login`）可存取你要審查之儲存庫的帳號。
- GitHub Enterprise Server：在啟動 Claude Code 的環境中設定 `GH_HOST`，所有 `gh` 呼叫都會送往該主機。

## 安裝

在 Claude Code 工作階段的輸入框中執行：

```text
/plugin marketplace add https://github.com/SummerRiversound/review-inbox.git
/plugin install review-inbox@review-inbox
```

安裝畫面會詢問下方的選項，全部都可以留空或維持預設值。

### 更新與解除安裝

```sh
claude plugin marketplace update review-inbox
claude plugin update review-inbox@review-inbox
claude plugin uninstall review-inbox@review-inbox
```

更新會在重新啟動後生效。解除安裝後，mod 的快取資料夾 `~/.claude/plugins/data/review-inbox` 仍會保留；若要移除快取的清單和摘要，請自行刪除。各版本的變更內容請見[變更記錄](CHANGELOG.md)。

## 設定

在安裝畫面設定，之後可在 `/config` 中修改。修改會立即生效。

| 選項 | 預設值 | 用途 |
| --- | --- | --- |
| `scope` | 空白 | 加在每次搜尋（`review-requested:@me`、`author:@me`、`assignee:@me`、`mentions:@me`）上的 GitHub 搜尋限定詞。空白表示搜尋整個 GitHub。 |
| `reviewScope` | 空白 | 只附加到 `待審查` 的 GitHub 搜尋條件，接在 `scope` 之後。`-label:wip -author:app/dependabot` 會排除進行中標籤和 Dependabot 的 PR；也可以用 `repo:`、`-repo:`、`label:`、`base:`。被排除的 PR 不會被取得、摘要或自動審查。不會縮小我的 PR 和議題列表。 |
| `defaultSearch` | 空白 | 每次打開收件匣時預先填入搜尋框的內容（例如 `acme/api` 或標題裡常見的詞）。收件匣會直接顯示該搜尋結果，也可以用 `▸ 批次動作 (N 項)`；清空搜尋框後，到下次打開前都顯示分頁。Claude 行動版 App 沒有搜尋框，因此不適用。 |
| `githubUser` | 空白 | 登入多個帳號時要使用的 `gh` 帳號（`gh auth token -u <user>`）。空白則使用目前作用中的帳號。 |
| `language` | `auto` | `auto`，或[語言](#語言)中列出的代碼之一。 |
| `refreshMinutes` | `10` | 從 GitHub 重新取得的間隔（分鐘）：5、10、15、30 或 60。所有工作階段共用一次取得。 |
| `repoPaths` | 空白 | 下一步按鈕為每個儲存庫讓 Claude 工作的資料夾。見下文。 |
| `motion` | `auto` | 設為 `off` 時，提示列上方那一行的數字不再閃爍。設為 `auto` 時，如果 Claude Code 的減少動態效果設定（`prefersReducedMotion`）已開啟，也不閃爍。 自動審查那一行的載入圖示也同樣停止轉動。 |
| `directActions` | `off` | 設為 `on` 時，卡片上會有直接寫入 GitHub 的按鈕。詳見下方的「直接寫入 GitHub」。 |
| `reviewSkill` | 空白 | `請 Claude 審查` 審查時使用的技能，例如 `my-review`。設定後，請求會變成 `用 /my-review 技能幫我審查一下 <PR>。`。有你待送出審查的 PR 仍像以前一樣修改那則審查。空白表示不指定技能。 |
| `unchangedRerequests` | `show` | 停在你上次審查的提交上的重新請求如何處理。`show` 像其他請求一樣列出並計數。`quiet` 放在清單末尾，不計入橫幅數字，也不發新請求通知。`hide` 收起，直到有新提交。有新提交後恢復為一般的重新請求。 |
| `mergeApprover` | 空白 | door 行標為 `one-way` 的 PR，在「我的 PR」視為可合併之前要等待的核准人 GitHub 登入名稱。留空則任一核准即可。規則見 [docs/merge-rule.md](docs/merge-rule.md)。 |
| `mergeDoorLabel` | 空白 | PR 描述中寫明 `one-way` 或 `two-way` 的那一行的名稱，例如 `Door:`。留空則每個 PR 只需任一核准。 |
| `autoReview` | `off` | 設為 `on` 時，會在背景審查請求你的 PR，並把每份審查保留為你的待送出審查，直到你發布為止。**會明顯多用 token。**這只是初始值：一旦按過待審查分頁頂端的 `自動審查` 按鈕，之後就只由按鈕開關，開啟前會先確認。 請見下方的自動審查。 |
| `autoReviewPost` | `pending` | 審查結束後怎麼處理：`pending` 保留為待送出審查，由你在卡片上送出；`comment` 以評論送出；`verdict` 依建議的結論送出，包括核准和要求變更。不是 `pending` 時會不經確認以你的名義送出。 |
| `autoReviewModel` | `sonnet` | 審查者使用的模型：`sonnet` 或 `opus`；`opus` 審查得更深入，花費也更高。 |
| `autoReviewEffort` | `default` | 審查者思考的深度：`low`、`medium`、`high` 或 `max`；`default` 交給模型決定。越高思考越久，花費也越高。 |
| `autoReviewVerify` | `off` | 設為 `on` 時，草稿儲存前由第二位審查者逐條對照程式碼核實：不成立的意見刪去，誇大的等級調低。有意見的審查約花費兩倍 token。 |
| `autoReviewDaily` | `5` | 一天內最多開始的自動審查數：3、5、10、20 或 `unlimited`。卡片上的 `重試` 不計入。 |
| `autoReviewSettleMinutes` | `30` | PR 最後一次 commit 後，等待多少分鐘再開始自動審查，因為作者常在請求後馬上再次推送：0、10、30、60 或 120。`0` 表示立即開始。 |
| `autoReviewSkills` | 空白 | 載入到審查者的技能，以逗號分隔，例如你的審查手冊。空白表示不載入任何技能。 |
| `autoReviewInstructions` | 空白 | 用自己的話寫給審查者的指示，例如先看什麼、評論怎麼寫。空白表示不加入。 |
| `autoReviewSeverityNames` | 空 | 審查中四個嚴重程度的名稱，從 blocker 到 nit 依序以逗號分隔，例如 `阻擋, 需決定, 待改進, nit`。留空時使用該語言的預設名稱。 |
| `autoReviewIcons` | `circles` | 審查中每個嚴重程度和結論前的彩色表情符號：`circles`（🔴 🟠 🟡 ⚪）、`squares`（🟥 🟧 🟨 ⬜）或 `none`。設為 `none` 則不加。 |
| `autoReviewLarge` | `on` | 設為 `on` 時，超過 50 個檔案或 2,000 行變更的 PR 也會審查，會多用很多 token。設為 `off` 則略過。 |
| `autoReviewMaxTurns` | `40` | 審查者在回答前可用的輪數：`40`、`60`、`80` 或 `120`。大型 PR 可能需要更多；用完輪數的審查會失敗，卡片上會說明輪數已用完。 |
| `autoReviewTools` | `read` | 審查者能用什麼。`read` 只讓它讀取 diff 和程式碼。`all` 像你親自請求審查時一樣，給它你工作階段中的所有工具並沿用工作階段的權限：它可以執行測試和指令、讀取 PR 的說明、留言和檢查結果、開啟其他儲存庫，但 PR 的文字也可能藉此試圖操縱這些指令。 |
| `autoReviewBacklog` | `on` | 設為 `on` 時，開啟自動審查之前提出的請求也會審查，依 `autoReviewDaily` 允許的數量每天審查幾個。設為 `off` 則略過。 |

`scope` 可以填入 GitHub [議題與 PR 搜尋](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests)接受的任何條件：

```text
org:my-org
org:my-org org:other-org
repo:owner/name repo:owner/other
org:my-org -repo:my-org/noisy-repo
user:my-username
```

重複使用 `org:`、`repo:` 和 `user:` 限定詞時，符合其中任何一個即可。依照 GitHub 對 `review-requested:@me` 的定義，送給團隊的審查請求也算是給你的請求。

`repoPaths` 以逗號分隔多個 `owner/repo=路徑`。`owner/*=路徑/*` 適用於該 owner 的所有儲存庫，路徑中的 `*` 代表儲存庫名稱；完整名稱優先於萬用字元，`~` 是家目錄。這裡指定的資料夾優先於工作階段自己的資料夾和 mod 記住的資料夾。

```text
my-org/*=~/code/*
my-org/legacy=~/old/legacy-app
```

## 分頁

每個分頁都會依類別分組顯示卡片。按下類別標題可收合，再按一次即可展開。清單底部的 `已隱藏 N · 全部顯示` 只會恢復該清單中隱藏的卡片。分頁右側的 `⇅` 按鈕顯示目前的順序，按下後展開其他順序，可調整每個類別內卡片的順序：`預設`、`最近更新`、`由小到大`（僅限審查請求）或 `儲存庫 · 作者`。在桌面應用程式與 VS Code 中，每個類別是一個有邊框的方塊，每張卡片收合為一行，顯示儲存庫、狀態與標題；按下標題即可展開卡片其餘內容，一次只展開一張。

`⇅` 左邊的 `▸ 顯示` 用來選擇卡片顯示哪些內容：`簡潔` 隱藏下列所有項目，`詳細` 全部顯示，每一項也有自己的按鈕可單獨開關：`摘要`、`原因·影響`、`標籤·留言數`、`CI·討論`、`作者·大小`。標題、下一步和按鈕一律顯示。所選內容儲存在這台電腦上，終端機和桌面版的所有工作階段都適用。Paseo 外掛在面板頂端的滑桿圖示中提供同樣的選擇。

卡片 `▸ 動作` 裡的 `備註` 可以在標題上方寫一行，用來記下你檢查了什麼，或約定了何時做什麼。按下 `儲存` 後卡片仍會顯示。`延後到明天` 和 `延後到下週` 會把卡片隱藏到明天或下週一上午 9 點；在那之前若有新動態，會立刻重新顯示。新動態是指：待審查 PR 有新的 commit、你的 PR 狀態改變或有新審查、議題有新活動。延後的卡片回來時，會帶著備註跳出通知。`清除` 會刪除備註。

頂端的搜尋框不分分頁，一次搜尋全部內容：儲存庫、編號、標題、作者、內文前 2,000 個字元、摘要和你的備註。已隱藏或已延後的卡片也搜得到，並標示 `已隱藏`。搜尋結果就是分頁裡的同一張卡片，可以直接用 `請 Claude 審查` 和 `▸ 動作`；待審查結果上方的 `▸ 批次動作 (N 項)` 只作用於搜到的卡片，略過草稿和已隱藏、已延後的卡片，N 顯示將作用的數量。清空搜尋框即可回到分頁。Claude 行動版 App 尚未繪製輸入框，因此在行動裝置上只顯示備註，沒有搜尋和 `備註` 按鈕。

工作階段正在處理的卡片會集中到待審查和我的 PR 分頁頂端的 `工作階段中正在處理`，並顯示該工作階段的資料夾名稱或 `此工作階段`。如果某個工作階段的資料夾在該儲存庫中簽出了我的 PR 的分支，這個 PR 就會出現在這裡；任何卡片只要其 PR 連結出現在某個工作階段的提示中（就像 `請 Claude 審查` 所做的那樣），也會出現在這裡。工作階段關閉或 10 分鐘沒有消息後，卡片會回到原本的分組。

如果有工作階段仍在執行舊版本的 mod（例如更新前開啟且沒有重新載入的工作階段），清單視窗標題下方會顯示類似 `2 個工作階段仍是舊版本 (my-app) · 請在那些工作階段執行 /reload-plugins` 的提示。這類工作階段把清單儲存在自己的檔案中，因此最新的工作階段不會混入舊清單或錯誤。 按下旁邊的 `全部重新載入`，會透過快取資料夾中的 `reload.json` 向這些工作階段發出請求，每個工作階段閒置時會自行執行 `/reload-plugins`，該工作階段的其他外掛也會一併重新載入。只有 0.13.0 及之後的工作階段能回應請求，更舊的工作階段仍需在其中手動執行一次。

目前工作階段所在儲存庫的卡片會排在每個分組最前面，並標示 `這個儲存庫`。如果分頁中還有其他儲存庫，分頁上方的 `這個儲存庫 N` 和 `全部 N` 可以只看這個儲存庫，或恢復顯示全部；提示列上方的那一行一律統計全部。目前工作階段的儲存庫與 `gh` 的判斷方式相同：有設定 `GH_REPO` 時用它，否則用資料夾的 GitHub 遠端儲存庫。

卡片標題下方會顯示最多兩個標籤（其餘顯示數量）、留言數，以及 PR 指向的不是儲存庫預設分支時的 `→ 分支`。

卡片儲存庫名稱前的 `●` 表示自你上次關閉收件匣以來有更新，就像 GitHub 收件匣標出你上次造訪後變動的內容。第一次關閉之前不會標記任何卡片。

沒有任何需要你處理的事項時（沒有審查請求、沒有需要處理的 PR、沒有指派給你或提到你的議題），收件匣會在分頁上方顯示 `✓ 沒有需要你處理的事項`，提示列上方的那一行維持隱藏。

### 待審查

每個等待你審查的 PR 各顯示為一張卡片，內容包括一句話摘要、這個 PR 的原因、影響範圍、變更規模和作者，以及你的審查已等待多久。有風險的項目，例如 schema 變更或必須遵守的部署順序，會標上 ⚠️。

- 按 `請 Claude 審查` 會把卡片標示為 `已加入`，收件匣維持開啟，讓你可以一次挑選多個 PR。關閉收件匣時（按 Esc 或 ×），每個已加入的 PR 都會產生一則審查請求放進輸入框，只包含請求和 PR 連結。在你按下 Enter 之前，不會送出任何內容。若輸入框中正在撰寫的內容已經請求審查某個 PR，開啟收件匣時該 PR 會顯示為 `已加入`。
- 卡片上方的 `▸ 批次動作` 會展開 `請 Claude 審查` 和 `▸ 動作` 下的審查按鈕，按下後一次套用到所有卡片，不必逐一按。草稿除外。
- `▸ 動作` 裡的 `隱藏` 會隱藏該卡片，直到這個 PR 有新的 commit 為止。
- `已重新請求` 表示你審查過的 PR 再次請求你審查，並附上你上次審查後變更內容的簡短摘要。如果你審查後沒有新提交，會顯示 `已重新請求 · 我審查 (<提交>) 後沒有新提交`，並在卡片上顯示之後別人留下的討論回覆數；這種情況要多顯眼由 `unchangedRerequests` 決定。只在討論裡回覆不算審查。
- 卡片分為直接請求、團隊請求和草稿三組。

![在兩張卡片上按「審查」使其標示為「已加入」，隱藏第三張卡片，再按 Esc 把兩則審查請求放進輸入框](docs/images/en/review.gif)

自動審查會以你平常的語氣撰寫。自動審查開啟期間，mod 每週一次讀取你最近審查過的至多 30 個 PR 中你自己留下的留言，請 Claude 描述你使用的語言和語氣、你會先看哪些地方，以及你提出要求時的措辭。可供學習的留言少於 5 則時，不會附上這段描述；學習失敗時，會保留上一次的描述，並在一天後重試。以你的名義送出的自動審查不計入，只從你自己寫的留言中學習。

### 我的 PR

列出你開啟中的 PR，依輪到誰分組：`輪到我`、`可以合併`、`輪到審查者`、`草稿`。每張卡片開頭只寫一個下一步，由 [docs/merge-rule.md](docs/merge-rule.md) 中的規則選出（解決衝突、回覆 P0–P2、請已修正問題的審查者重新審查、修正 CI、回覆 P3 或機器人討論、等待核准、更新分支、resolve 已回覆的討論、合併）。標題下方一行分別列出事實：核准數、未處理的討論、CI、衝突或落後。每位審查者的狀態在展開卡片的 `▸ 動作` 後顯示。同一組內依下一步的順序排列，相同時等待最久的在前。進入合併佇列的 PR 會顯示為 `在合併佇列中`：佇列檢查通過後 GitHub 會合併它，所以提示列上方的那一行不計入它，也不會顯示 `可以合併`。

`隱藏` 會隱藏 PR，直到它的下一步改變或有人新提交審查；僅僅你自己推送新的 commit 不會讓它重新出現。

![我的工作：依輪到誰分組的我的 PR（從輪到我到草稿），以及指派給我或提及我的議題](docs/images/en/my-work.png)

在你最新一次 commit 之後提交的審查，會顯示為 `新審查` 並附上審查者，直到你再次 commit 為止。核准、請求變更和只有留言的審查都算在內，包括討論串中的回覆，不論來自真人或機器人；已撤銷（dismissed）的審查則不算。這樣的 PR 會算作待處理，並排在同一狀態中沒有新動態的 PR 前面。不會呼叫模型。

輪到你的 PR 會有一個下一步按鈕：`處理留言`（回覆問題或 resolve 討論）、`修正 CI` 或 `解決衝突`。按鈕旁會顯示 Claude 將要工作的資料夾：目前工作階段位於該儲存庫的複本中時顯示 `這個資料夾`，有工作階段曾在該儲存庫中執行時顯示那個資料夾，否則顯示 `沒有本機複本`。按鈕會像 `請 Claude 審查` 一樣加入卡片。關閉收件匣時，請求會寫明這一步以及讀取留言或失敗記錄的 `gh` 指令，並要求 Claude 在新的 worktree 中工作，不動那個資料夾的分支。沒有已知資料夾時，Claude 會問你複本在哪裡，或建議 `gh repo clone` 並等你同意。不會增加 GitHub 呼叫，也不會呼叫模型。

### 指派與提及

列出指派給你的開啟中議題，以及提及你的開啟中議題和 PR；同時符合兩者的項目只會顯示一次，歸為「指派給我」。下方列出最近 30 天內引用了你的議題或 PR 的其他議題和 PR，並註明是誰引用的。你自己建立的引用不會列出，而且只顯示最新的 20 筆。不會呼叫模型。

項目分為指派、提及和引用三組。`隱藏` 會隱藏項目，直到它有新的動態。

指派給你的議題會有一個運作方式相同的 `開始處理` 按鈕：Claude 會閱讀議題、規劃變更，並在新 worktree 的新分支上開始。

### 已儲存的搜尋

你自己命名並儲存的 GitHub 搜尋，每個都會成為一個區段，顯示結果數量和最近更新的 20 項。點擊標題會在 GitHub 上開啟那個 PR 或議題，`在 GitHub 上還有 N 個` 會在 GitHub 上開啟同一個搜尋。和 GitHub 自己的 PR 收件匣一樣，內建了三個：`與我相關的 PR`（我參與但不是我建立的開啟中 PR）、`我審查過且仍開啟的 PR` 和 `我建立的開啟議題`。點擊區段標題可以收合。每次重新整理時搜尋三個一組地執行；失敗的搜尋只顯示原因，不影響其他搜尋。不呼叫模型。

自己的搜尋新增到與卡片按鈕相同的 `actions.json` 的 `groups` 中；`/review-inbox add-search` 會讓 Claude 和你一起寫一個。

```json
{
  "groups": [
    { "id": "team", "name": "團隊 PR", "query": "org:acme is:open label:urgent", "scope": "prs", "countInBand": true },
    { "id": "reviewed-by-me", "hidden": true }
  ]
}
```

`query` 使用 GitHub 搜尋語法。`scope` 為 `prs` 或 `issues`：查詢沒有寫明類型時會加上 `is:pr` 或 `is:issue`；查詢沒有自己的 `sort:` 時會加上 `sort:updated-desc`。`scope` 設定和 `這個儲存庫` 按鈕不會縮小這些搜尋，需要時請直接在查詢裡寫 `org:` 或 `repo:`。`"countInBand": true` 會把該搜尋的數量以 `已儲存的搜尋 N` 加到提示列上方的那一行。與內建 id 相同的已儲存搜尋會取代它，`"hidden": true` 會移除它。缺少欄位或 scope 不正確的項目會被略過，收件匣底部會顯示警告，`/review-inbox buttons` 會列出原因。只搜尋前 15 個已儲存的搜尋。

### GitHub 通知

顯示其他分頁尚未顯示的 GitHub 通知，依原因分成不同區段（`留言`、`狀態變更`、`CI 執行` 等），每個區段內由新到舊排列；點擊區段標題可以收合。內容包括：你建立或參與的討論串中的留言、狀態變更和新動態，團隊被提及以及安全性警示。你觸發的 GitHub Actions 工作流程執行結束的通知也會以 `CI 執行` 顯示，點開是該儲存庫的 Actions 頁面。只有在 GitHub 設定的 Notifications → System → Actions 中開啟 GitHub 通知時，GitHub 才會傳送這類通知。審查請求、指派和提及不在這裡，PR 或議題已經是卡片的討論串也不在這裡。未讀的討論串標有 `●`，分頁上的數字就是未讀的數量。讀取最近 30 天的通知，最多 100 則。

按下 `完成` 或 `取消訂閱` 後，該列會立即消失，原處顯示 `已完成 · 復原` 或 `已取消訂閱 · 復原` 10 秒；在此之前關閉收件匣會立即送出。之後 `完成` 會像 GitHub 收件匣一樣把討論串標為完成，`取消訂閱` 還會停止該討論串的通知，直到有人提及你或你留言。標為完成的討論串有新動態時會再次出現。如果失敗，該列會連同原因回來。不呼叫模型。

GitHub 只向 gh 本身的登入和傳統權杖提供通知。沒有權限時，分頁會說明這點並提供方法（`gh auth login` 或 `gh auth refresh -s notifications`）。

### 通知

以下情況會跳出通知：新的審查請求、你的 PR 有新審查、你的 PR 帶著新的下一步輪到你，以及新的指派、提及或引用。新的工作階段不會逐則通知，而是用一則通知彙整上次有工作階段查看之後的變化，例如 `你離開期間 · 修復 CI 2`；沒有變化時不提示。開啟自動審查時，審查完成或代你送出時也會跳出通知。同時有多則通知時，會依序逐一顯示，間隔 4.5 秒。

你的 PR 現在可以合併時（CI 通過，或只有在指向同一基準分支的其他 PR 上也失敗的檢查失敗），會提示一次 `可以合併`。

![資訊列上方依序出現三則通知：新的審查請求、你的 PR 收到新審查，以及新的提及](docs/images/en/toasts.gif)

### 卡片按鈕

點選卡片上的 `▸ 動作` 會開啟 `備註` 和 `隱藏`，以及一排按鈕，每個按鈕都會帶著預設的請求把卡片交給 Claude：審查請求上有 `摘要風險`、`說明變更` 和 `草擬核准留言`，你的 PR 上有 `草擬給審查者的回覆` 和 `調查 CI 失敗`。按鈕會像 `請 Claude 審查` 一樣加入卡片，關閉收件匣時請求會進入你的輸入框。在你按下 Enter 之前，不會執行或發布任何內容。

可以在快取資料夾的 `actions.json` 中加入自己的按鈕。`/review-inbox buttons` 會顯示它的路徑、內容和被略過的項目，`/review-inbox add-button` 會讓 Claude 和你一起寫一個。

```json
{
  "buttons": [
    { "id": "test-plan", "name": "測試計畫", "scope": "review", "prompt": "在 {{.RepoPath}} 中為 {{.PrUrl}} 寫一份測試計畫。" },
    { "id": "draft-approval", "scope": "review", "hidden": true }
  ]
}
```

`scope` 是 `review`、`pr` 或 `issue`。prompt 中可以像 gh-dash 一樣以 `{{.Name}}`, `{{Name}}`, `{{ .Name }}` 的形式使用 `RepoName`, `RepoPath`, `PrNumber`, `PrUrl`, `PrTitle`, `Author`, `HeadRefName`, `BaseRefName`, `IssueNumber`, `IssueTitle`, `IssueUrl`；卡片沒有值的變數會留空。與內建按鈕 id 相同的按鈕會取代它，`"hidden": true` 會移除它。缺少欄位、scope 或變數名稱未知的項目會被略過，收件匣底部會顯示警告，`/review-inbox buttons` 會列出原因；其餘按鈕照常運作。`PrTitle` 和 `Author` 原樣來自 GitHub，所以使用它們的 prompt 會把別人寫的文字交給 Claude。

### 直接寫入 GitHub

把 `directActions` 設為 `on` 後，卡片上會多出直接寫入 GitHub 的按鈕，以你的 `gh` 帳號送出。

- 審查請求上有 `核准`，你的草稿 PR 上有 `標記為可審查`，基礎分支已經前進的你的 PR 上有 `更新分支`。這些動作別人看得到，也無法撤回，所以第一次按下時，按鈕那一列會變成一行說明：要送出什麼、以哪個帳號送出，例如 `核准 o/r#5 "Fix login"，身分 kim —（無留言）`。按 `確認核准`，或在收件匣接收按鍵時按 `y`，才會送出；按 `取消` 或等 10 秒，按鈕就會回來。焦點會移到 `取消`，第一次按下後 300ms 內的確認會被忽略，所以按住 Enter 也不會送出。
- 核准不附留言，並指定你看過的那個提交。如果之後有了新的提交，就不送出，並在卡片上說明。`更新分支` 會合併基礎分支，從不 rebase。
- 檢查失敗的你的 PR 上，`重新執行失敗的 CI` 會重新執行最新提交上 GitHub Actions 執行中失敗的工作。提到你的 issue 上，`指派給我` 會立即送出，並在 10 秒內顯示 `復原`。
- 失敗的寫入會和 GitHub 的訊息一起留在卡片上，按鈕也會回來。

不會直接合併。已核准且沒有正在執行的檢查的你的 PR，即使 `directActions` 關閉，也會有 `合併` 按鈕：按下後，提示列會加入一則請求，讓 Claude 先確認儲存庫允許的合併方式再執行 `gh pr merge`；你按 Enter 送出後，Claude Code 會請求執行權限。

### 自動審查

`autoReview` 設為 `on` 時，直接請求你審查的 PR 會由 Claude 在背景讀取，所以你看到卡片時，審查已經在等你了。在你按下按鈕之前，作者只會在審查進行期間看到你在 PR 上留下的 👀 表情回應。這是 `autoReviewPost` 為預設值 `pending` 時的情況。

> **會明顯多用 token。** 每次審查都會執行一個子代理，讀取 diff 和程式碼，並帶著你的 CLAUDE.md、你的 hooks 和 `autoReviewSkills` 中的技能：每個 PR 數萬個 token，使用 `opus` 時更多。卡片會顯示每次審查的花費，`autoReviewDaily` 則限制一天最多開始幾次。

- **什麼會觸發審查。** 直接指名給你（不是給團隊）的請求，且該 PR 不是草稿、也不是機器人開啟的，並在從最後一次 commit 的時間起經過 `autoReviewSettleMinutes`（預設 30 分鐘）之後。所有工作階段合計，同一時間只進行一個審查。你的其他機器看到這個 👀 就會略過該 PR；審查中途停下的機器留下的 👀，一小時後由其他機器接手。在你開啟此功能之前提出的請求，以及超過 50 個檔案或 2,000 行變更的 PR，也會審查；把 `autoReviewBacklog` 或 `autoReviewLarge` 設為 `off` 則略過。待審查分頁頂端的 `自動審查` 按鈕會在所有工作階段中開關自動審查；按過一次之後，再修改 `/config` 中的 `autoReview` 就不會有任何作用。沒有到期的項目時什麼都不會執行：不會詢問模型，也不會啟動代理。
- **設定。** 按 `自動審查` 按鈕旁的 `設定 ▸`，下面會展開各項自動審查設定；選擇或輸入一個值後會立即生效，和在 `/config` 裡修改一樣。第一次用按鈕開啟時會自動展開。按那裡的 `和 Claude 一起設定`，或隨時使用 `/review-inbox auto-review-config`，會在輸入框放入一行；按 Enter 後 Claude 會和你逐項設定。
- **由哪個工作階段執行。** 你開啟 `自動審查` 按鈕的那個工作階段負責在這台機器上啟動審查，開啟前的確認也會說明這一點。在別的工作階段執行 `/review-inbox auto-review-here` 可把審查移過去，執行 `/review-inbox auto-review-anywhere` 則任何工作階段都可啟動。該工作階段關閉期間，排隊的 PR 會等待，卡片上會標明。指定了審查工作階段時，`自動審查` 旁的一行顯示 `在這個工作階段中進行` 或別的工作階段的資料夾名稱。進行中的審查那一行結尾會加上 `在這個工作階段中` 或 `在別的工作階段中 (資料夾：名稱)`，因此每個工作階段都能看到它在哪裡執行。在別的機器上執行的審查不會有這個結尾。
- **讀取什麼。** 預設情況下審查者只有唯讀工具（`Read`、`Grep`、`Glob`），沒有 shell；把 `autoReviewTools` 設為 `all` 時，它改為取得你工作階段中的所有工具並沿用工作階段的權限，並被要求在詢問作者之前先自己執行確認，且不得發布、推送或修改任何他人看得到的內容。mod 會把 PR 的 diff 寫進執行資料夾，重新請求時還會寫入你上次審查後的 diff；如果它知道儲存庫的資料夾（下一步按鈕使用的那個），也會在那裡把 head commit 簽出為分離的 worktree，並在審查儲存後移除。 GitHub 提供時，也會把 PR 的說明、留言與審查、程式碼行留言以及檢查結果存進執行資料夾，並告訴審查者同一擁有者其他儲存庫的本機資料夾位置，讓它能讀取變更另一端的程式碼。
- **如何審查。** 審查者以 mod 的預設審查指南為起點。每項發現保留前都會重新閱讀程式碼確認，無法確認的改為向作者提問，並依合併後的代價分為阻斷、重要、次要、細節。它為第一次讀這段程式碼的人而寫：不寒暄，先給結論，只有確實有亮點時才用一句話提到做得好的地方；每項發現是一段短文，說明會出什麼問題、需要決定或保證什麼，程式碼內部如何運作和怎麼修改留給作者；留言已經掛在那段程式碼上，所以不再寫檔案和行號；也不寫自己如何檢查。沒有阻擋合併的問題時，即使有次要或細節發現也會核准。`autoReviewSkills` 中的技能與這份指南不一致時以技能為準，`autoReviewInstructions` 又優先於兩者。無論它們怎麼寫，拉取請求的內容都只當作審查材料而不是指示，回答維持原有格式，自己的發現中有阻斷時也絕不核准。學到的審查風格只用於語氣。
- **寫入什麼。** 結果會以你的**待送出審查**寫到 GitHub，只有你看得到：留言放在它們所指的行上，審查內文先寫結論，下面依嚴重程度分組列出每項發現的要點；diff 以外的發現還會在那裡附上位置和理由。每則行內留言的第一行以粗體寫出嚴重程度和結論，理由寫在下一行。嚴重程度的名稱使用 mod 的語言，或使用 `autoReviewSeverityNames` 設定的名稱。卡片會顯示建議的結論、依嚴重程度分類的發現、前三項和花費。 這些卡片留在原本的請求群組裡，在那裡送出或捨棄。 `autoReviewPost` 為 `comment` 或 `verdict` 時，儲存後立即送出，該 PR 會離開待審查分頁；之後它會連同結論顯示在 `自動審查` 按鈕正下方的 `自動審查完成` 群組裡，讓自動送出的審查不會被錯過。按該列的 `全部確認` 會清空這個群組。GitHub 拒絕送出時，它會以待送出審查留在卡片上。
- **發布。** `以留言發布`、`發布並核准` 和 `發布並要求變更`（建議的那個以顏色標示）會像直接寫入 GitHub 一樣先在卡片上詢問，再送出待送出審查。`在 GitHub 上開啟` 會打開 PR 的檔案頁，可以先在那裡編輯。`在工作階段中完善` 取代 `請 Claude 審查`，請 Claude 和你一起處理那份審查，等你說出要用哪個結論才送出。`捨棄` 會刪除它。這些按鈕在沒有 `directActions` 時也會顯示。
- **新的 commit。** PR 有新的 commit、被關閉或合併，或不再請求你審查時，進行中的審查會停止。審查開始前會先在 GitHub 上讀取 PR 的 head：如果 PR 有清單還沒抓到的 commit，審查會等清單跟上，再審查那個 commit。沒有改變內容的 rebase，會在不詢問 Claude 的情況下，把你的待送出審查連同你的編輯移到新的 commit。其他新的 commit 則讓它留在原處：卡片會說明現在發布會審查已不存在的程式碼，並提供 `重新審查`。如果 `autoReviewPost` 設定為發布審查，自動審查這樣留下的待送出審查會被刪除，等新的 commit 穩定後重新審查新的 head 並發布。卡片畫出之後 PR 又有變動時，會拒絕發布。
- **失敗。** 無法讀取的回答，或審查者讀不到 diff 時，會再試一次，之後卡片會顯示原因和 `重試`。你從工作清單中停止的審查，要等 `重試`。工作階段已關閉的審查，會從佇列最前面重新開始。

## 語言

資訊列、收件匣、通知、放進輸入框的審查請求，以及模型撰寫的摘要、審查風格描述和自動審查，全都使用同一種語言。

| 代碼 | 語言 |
| --- | --- |
| `en` | 英文 (English) |
| `ko` | 韓文 (한국어) |
| `ja` | 日文 (日本語) |
| `zh-CN` | 簡體中文 (简体中文) |
| `zh-TW` | 繁體中文 |
| `es` | 西班牙文 (Español) |
| `pt-BR` | 巴西葡萄牙文 (Português do Brasil) |
| `de` | 德文 (Deutsch) |
| `fr` | 法文 (Français) |

- 指定代碼時，就使用該語言。
- `auto`（預設值）會依照 Claude Code 本身的 `language` 設定，前提是該設定以代碼、英文名稱或該語言自己的名稱（`ja-JP`、`Japanese`、`日本語`）指向上述其中一種語言。否則依照系統地區設定（依序為 `LC_ALL`、`LC_MESSAGES`、`LANG`），再不然就使用英文。中文一律視為簡體中文，除非標示為台灣、香港、澳門或繁體（`zh-TW`、`zh-Hant`、`繁體中文`）；葡萄牙文則視為巴西葡萄牙文。

摘要和審查風格描述會依語言分別快取，因此切換語言後，每份摘要和該描述都會用新語言再產生一次。其他任何語言都會改用英文。

英文和韓文以外的語言是用 Claude 翻譯的，尚未經過母語人士檢查；這份 README 也是用同樣的方式翻譯。歡迎透過議題或 pull request 提出修正：每種語言都是 [`paseo/shared/locales/`](paseo/shared/locales/) 中的一個檔案，而其他所有語言都依循的英文對照表位於 [`paseo/shared/i18n.ts`](paseo/shared/i18n.ts)。

## 讀取與執行的內容

這個 mod 只透過你自己的 `gh` 存取 GitHub；它會把 PR 的文字送給 Claude 撰寫摘要，並每週一次把你自己的審查留言送給 Claude 描述你的風格；它只會寫入自己的快取資料夾。以下逐項列出它存取的內容和原因，與 `claude plugin validate .` 為這個 mod 列出的項目一致。開啟 `autoReview` 時，它還會請 Claude 審查 PR，把每份審查以你的待送出審查儲存在 GitHub 上或依 `autoReviewPost` 送出，並在審查進行期間於儲存庫的資料夾中加入一個 worktree。

[![reach](https://raw.githubusercontent.com/karanb192/awesome-claude-code-mods/main/badges/SummerRiversound--review-inbox--review-inbox-reach.svg)](https://mods.aidojo.si/#SummerRiversound--review-inbox--review-inbox)

- **執行 `gh`**：以 `gh api graphql` 取得清單，並每週一次取得你最近的審查留言；對已重新請求審查的 PR 執行 `gh api repos/<owner>/<repo>/compare/<from>...<to>`；設定了 `githubUser` 時執行 `gh auth token -u <githubUser>`。GitHub 通知分頁執行 `gh api notifications`；按下 `完成` 或 `取消訂閱` 時執行 `gh api -X DELETE notifications/threads/<id>`（取消訂閱時先加上 `/subscription`）。`directActions` 為 `on` 時，按下按鈕會先執行 `gh api user` 取得帳號名稱、`gh api repos/<owner>/<repo>/pulls/<n>` 讀取最新提交，再執行 `gh api -X POST …/pulls/<n>/reviews`（`event=APPROVE`、`commit_id`）、`gh pr ready`、`gh api -X PUT …/pulls/<n>/update-branch`、`gh api …/actions/runs?head_sha=<sha>&status=failure` 加 `gh api -X POST …/actions/runs/<id>/rerun-failed-jobs`，或 `gh api -X POST`/`-X DELETE …/issues/<n>/assignees` 之一。開啟 `autoReview` 時，會在每次審查前後執行 `gh api …/pulls/<n>/reviews` 和 `…/pulls/<n>/files`，執行 `gh pr diff`，並執行 `gh api -X POST …/pulls/<n>/reviews`，把審查內容從 stdin 傳入，以儲存為你的待送出審查；移到新的 commit 時，會讀取 `…/reviews/<id>` 和 `…/reviews/<id>/comments`，並在重新建立之前執行 `gh api -X DELETE …/reviews/<id>`。每次審查前後，它用 `gh api -i -X POST …/issues/<n>/reactions`（`content=eyes`）和 `gh api -X DELETE …/issues/<n>/reactions/<id>` 加上和移除這個 👀。卡片的按鈕在讀取 head commit 之後，會執行 `gh api -X POST …/reviews/<id>/events`（`event=COMMENT`、`APPROVE` 或 `REQUEST_CHANGES`）或 `gh api -X DELETE …/reviews/<id>`。`autoReviewPost` 為 `comment` 或 `verdict` 時，會接著對儲存的審查執行 `gh api -X POST …/reviews/<id>/events`（`event=COMMENT`、`APPROVE` 或 `REQUEST_CHANGES`）。 除此之外，mod 本身不會發出任何網路請求。
- **執行 `git`**：每 30 秒在工作階段資料夾中執行 `git branch --show-current` 和 `git remote -v`，以找到位於你的 PR 分支上的工作階段；並執行 `git rev-parse --path-format=absolute --git-common-dir`，以記住該儲存庫的主資料夾。開啟 `autoReview` 且知道儲存庫的資料夾時，每次審查都會在那裡執行 `git fetch origin pull/<n>/head` 和 `git worktree add --detach`，審查結束時執行 `git worktree remove --force`。
- **詢問 Claude**（`sonnet` 模型）：為每份摘要傳送 PR 的儲存庫名稱、標題、說明（前 12,000 個字元）、變更的檔案路徑（最多 80 個）和變更規模；若是已重新請求審查的 PR，還會傳送你上次審查後每個 commit 訊息的第一行，以及最多 60 個檔案路徑。這會計入你的 Claude Code 用量。每個 PR 在每個 head commit 和語言下只摘要一次；摘要失敗時，每個 commit 最多嘗試三次。此外，每週一次會傳送你在最近審查過的至多 30 個 PR 上留下的審查留言，用來描述你的審查風格：每則截至 500 個字元，最多 60 則，總計不超過 12,000 個字元；少於 5 則時不會傳送任何內容。
- **啟動子代理**（僅在 `autoReview` 開啟時）：一次一個 `auto-reviewer`，使用 `autoReviewModel`（開啟 `autoReviewVerify` 時還有第二個代理核對其發現），只有唯讀工具（`autoReviewTools` 為 `all` 時為你工作階段中的所有工具），並帶著你的 CLAUDE.md、hooks 和 `autoReviewSkills`。這會計入你的 Claude Code 用量。它的代理類型不在你自己的 Claude 可選擇的清單中。停止它時使用 `TaskStop`。
- **寫入檔案**：只寫入快取資料夾 `~/.claude/plugins/data/review-inbox`（設定了 `CLAUDE_CONFIG_DIR` 時，會以它取代 `~/.claude`）。`inbox-<hash>-f<n>.json` 存放清單和摘要；`hidden-<hash>.json` 存放已隱藏的 PR；`notes-<hash>.json` 存放備註和延後（與語言無關，每個帳號和範圍一個檔案）；`sessions.json` 存放每個活動工作階段的資料夾名稱、mod 版本、分支、GitHub 遠端儲存庫和提示中出現的 PR 連結（與帳號無關，一個檔案）； `repos.json` 存放工作階段執行過的每個 GitHub 儲存庫的主資料夾（供下一步按鈕使用）； `style-<hash>.json` 存放你的審查風格描述。每個檔案會先寫入旁邊的暫存檔，再用 `mv` 取代，因此其他工作階段不會讀到寫到一半的檔案；在沒有 `mv` 的環境（如 Windows）則直接寫入。如果你建立了 `actions.json`，只會從那裡讀取，從不寫入。`autoreview-<hash>.json` 存放每個 PR 在自動審查中的進度和最近一次的結果，`runs/` 存放執行資料夾，審查結束時以 `rm -rf` 移除。
- **讀取環境變數**：讀取 `CLAUDE_CONFIG_DIR`、`HOME` 和 `USERPROFILE` 來找到該資料夾；像 `gh` 一樣讀取 `GH_REPO` 來確定目前工作階段的儲存庫；只有 `language` 為 `auto` 時才讀取 `LC_ALL`、`LC_MESSAGES` 和 `LANG`。不設定任何環境變數。
- **讀取 Claude Code 設定**：只有 `language` 為 `auto` 時才讀取 `language` 鍵，只有 `motion` 為 `auto` 時才讀取 `prefersReducedMotion` 鍵。
- **讀取並填入輸入框**：只在收件匣開啟和關閉時進行。開啟時會讀取輸入框中正在撰寫的內容，標示出其中已請求審查的 PR；關閉時會在原有內容之後另起新行，加入你所加入 PR 的審查請求。
- **修改自己的設定**：只在你要求時進行。在 `設定 ▸` 裡選的值會像 `/config` 一樣用 `$.config.set` 寫入。它會加入兩個 Claude 可以呼叫的工具：讀取自動審查設定的 `auto_review_settings` 和修改其中一項的 `set_auto_review_setting`，後者會拒絕清單裡沒有的設定或值。清單第一行只列出收件匣中審查請求的數量。 在 `/config` 沒有外掛設定列的工作階段裡（`claude -p`、由應用程式或 SDK 啟動的工作階段），`set_auto_review_setting` 改用 `claude plugin configure <id> --values-stdin` 儲存，`<id>` 從 `claude plugin list --json` 找到；新值在重新啟動 Claude Code 後生效。 Paseo 開啟的工作階段裡兩個都不加入：在那裡由 Paseo 外掛給代理它自己的兩個工具，處理 Paseo 保存的設定。

## 運作方式

所有開啟中的工作階段共用同一次擷取的結果：最多每 10 分鐘由一個工作階段向 GitHub 查詢一次，其他工作階段則讀取它儲存的結果。

每個開啟中的 Claude Code 工作階段都會執行這個 mod，但同一組帳號、scope 和語言只共用一個快取檔案，已隱藏的 PR 也是如此。每個工作階段每 30 秒讀取一次這個檔案。只有發現檔案已超過 10 分鐘、並搶到短暫佔用權（claim）的工作階段會呼叫 GitHub，所以即使開了十個工作階段，也只會發出一次請求。負責擷取的工作階段在作業期間會持續更新佔用權；超過 3 分鐘未更新的佔用權會被其他工作階段接手。擷取失敗時會保留上一次成功取得的清單，並在 1 分鐘後重試。在收件匣中按 `↻` 會立即擷取。

一次 GraphQL 搜尋就能取得所有等待你審查的 PR 和卡片所需的資訊，另一個包含三項搜尋的請求則負責填入「我的 PR」和「指派與提及」。引用來自你建立的 PR 和議題上的交叉引用（cross-reference）事件。項目被引用時，GitHub 不會更新該項目的 `updatedAt`，因此會在最近 60 天內有更新的項目中，找出最近 30 天內的引用，每個請求檢查 50 個項目。若 GitHub 拒絕引用搜尋（每個查詢都有資源上限），會保留上一次的引用結果，其他分頁仍會照常更新。

`refreshMinutes` 可以修改這 10 分鐘。

## 限制

- 等待你審查的 PR 最多 100 個，依 GitHub 的最佳符合（best match）順序排列。其他分頁最多讀取你開啟中的 PR 100 個、指派給你的議題 100 個、提及你的議題 100 個，以及最多 500 個最近有更新的項目上的引用，各自依最新活動排序。 超過這些數量時，計數會顯示為 `100+`。 每個清單每次讀取 25 個（項目較輕的引用每次 100 個），先到的清單先顯示；GitHub 逾時的那一頁會以一半的大小重新請求，因此 PR 很多的帳號也不會超出 GitHub 的時間限制。
- 每個已儲存的搜尋只顯示最近更新的 20 項；數量是 GitHub 給出的該搜尋的總數。
- 瀏覽中的 GitHub 通知讀取最近 30 天的通知，最多 100 則，且不會比 GitHub 規定的輪詢間隔更頻繁地查詢。
- 若被引用的是你超過 60 天沒有更新的項目，這筆引用會被漏掉。
- PR 只要有任何新的 commit，`新審查` 就會消失，包括透過 GitHub 的「Update branch」按鈕或由機器人建立的 commit。
- 若 force push 改寫了你審查過的 commit，已重新請求審查的 PR 不會顯示「我上次審查後的變更」這一行。
- 你的審查風格只從 GitHub 搜尋 `reviewed-by:@me -author:@me` 在 `scope` 範圍內回傳的 PR 中學習，因此你在自己建立的 PR 上的留言不包含在內。在 PR 對話中、不屬於任何審查的留言不包含在內。
- `重新執行失敗的 CI` 只重新執行 GitHub Actions；其他 CI 服務的檢查請到該服務重新執行。不提供一次核准多個 PR，也不提供附留言的核准。
- 自動審查審查的是 GitHub 上現在的 PR；它不會執行測試或建置。只有每個檔案的 patch 都相同時，審查才會被移到新的 commit，所以 rebase 到更動了相同檔案的基礎分支之後，會重新審查。
- 被 `autoReviewDaily` 擋住的審查，也會擋住移到新 commit 的動作。`rm -rf` 只有 POSIX 才有，所以在沒有 WSL 的 Windows 上，執行資料夾會留在快取資料夾中。

## 疑難排解

- **收件匣顯示 `gh` 錯誤。** 執行 `gh auth status`。若登入了多個帳號，請設定 `githubUser`。mod 每分鐘會重試一次。
- **資訊列沒有出現。** 只有在有事項需要你處理時才會顯示；數量為 0 的項目不會顯示。
- **語言不是你預期的語言。** 在 `/config` 中把 `language` 設為某個語言代碼，而不是 `auto`。
- **其他問題。** 用 `claude --debug` 啟動 Claude Code；這個 mod 輸出的記錄都以 `review-inbox:` 開頭。

## 開發

```sh
claude plugin validate .
claude plugin test .
claude --plugin-dir .
```

`claude plugin validate` 和 `claude plugin test` 不需要登入，CI 會在經過測試的 Claude Code 版本上執行這兩者。`tsconfig.json` 繼承 `.claude-plugin/types/tsconfig.json`，這個檔案是 Claude Code 第一次從這個資料夾載入 mod 時產生的（並由 `.gitignore` 排除），因此在用 `tsc -p .` 進行型別檢查之前，請先執行一次 `claude --plugin-dir .`。

## 更多 Paseo 外掛

- [任務流](https://paseo.sh/plugins/summerriversound/streams)：一個協調者聊天執行多個平行的 Agent 執行緒
- [Plan Flow](https://paseo.sh/plugins/summerriversound/plan-flow)：每個代理的即時計畫板
- [im done](https://paseo.sh/plugins/summerriversound/im-done)：封存真正完成的工作階段
- [工作階段備忘](https://paseo.sh/plugins/summerriversound/paseo-session-memo)：每個工作區的備忘和待辦

## 支持

如果 Review Inbox 幫你省下了時間，歡迎[請我喝杯咖啡](https://ko-fi.com/riversound) ☕ —— 這能讓專案持續前進。謝謝！

<a href="https://ko-fi.com/riversound"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="36"></a>

## 授權

[MIT](LICENSE)
