# 預米蛋餅｜型態學掃盤分析

財金網站期末專題。

- 網站：<https://yumi-danbing.pages.dev/>
- 驗算實驗室：<https://yumi-danbing.pages.dev/lab/>
- 期末驗算 Excel：[預米蛋餅_驗算.xlsx](excel/預米蛋餅_驗算.xlsx)

## 題目

技術分析常說「看到頭肩底就買」，但新手不知道怎樣才算頭肩底、什麼價位算突破、看錯時該在哪裡認錯。本站定時掃描台股與加密貨幣，找出頭肩底與收斂三角，把判斷過程寫成公式，讓使用者能自己驗算每一個數字。

## 功能

| 功能 | 說明 |
|---|---|
| 型態圖表 | 台股與加密貨幣的頭肩底、收斂三角，可依週期、狀態、離頸線距離、股價等條件篩選，並儲存「我的篩選」 |
| 計算說明 | 每張頭肩底圖表下方說明結果怎麼來，展開可看實際數值代入公式 |
| 驗算實驗室 | 修改輸入值即時重算五大核心計算，並標出對應的 Excel 儲存格 |
| 金融知識教室 | 從 K 線到停損的入門教學，附兩支 30 秒動畫 |
| 部位風險計算機 | 延伸工具，依「一筆最多虧幾 %」反推可買數量 |

## 五大核心計算

| 編號 | 計算 | 公式 |
|---|---|---|
| C01 | 頸線價格 | N(t) = N1 + (N2 − N1) × (t − t_N1) ÷ (t_N2 − t_N1) |
| C02 | 突破判定 | 已收盤 K 棒最高價 > 當根頸線 × (1 + 緩衝)；4 小時 0.5%，日線與週線 1% |
| C03 | TP1 目標價 | H × (頸線中點 ÷ H)^1.414 |
| C04 | TP2 與失效價 | TP2 = 基準頸線價 × (1 + 頭到頸線漲幅)；失效價突破前為頭部低點，突破後為右肩低點 |
| C05 | 型態完整度評分 | 雙肩 30 + 頭部 25 + 頸線 25 + 突破 20 |

分數只描述圖形標不標準，不代表上漲機率。本站是型態偵測工具，不是投資建議。

## 使用方式

1. 打開網站，按「進入網站」，從清單選一個頭肩底。
2. 往下看「計算說明」，展開「五大核心計算」查看這張圖的數值代入。
3. 右肩確認後可按「驗算這張圖」，把同一組數字帶進驗算實驗室。
4. 想看參數變化，打開[案例 C](https://yumi-danbing.pages.dev/lab/#C)，把檢查棒最高價由 108.2 改成 108.5：突破判定變成「是」，失效價由 76 上移到 93，TP2 金額不變。
5. 下載 Excel，在「驗算」工作表的 G 欄填入相同數字，核對兩邊結果。

## 組員分工

| 組員 | 負責內容 |
|---|---|
| 林奕翔 | 技術架構與實作網站 |
| 施玟嘉 | 測試、除錯、找想法 |
| 邱芷盈、黃薇 | 影片、報告製作 |

## 資料來源

| 市場 | 來源 |
|---|---|
| 加密貨幣 | 幣安、OKX、Gate 的公開 K 線 |
| 台股 | 股票清單：證交所、櫃買中心；K 線：Yahoo Finance |

全部是公開資料，不需要金鑰。GitHub Actions 定時執行 `scanner/`，掃描後更新網站：加密貨幣每 4 小時，台股平日 08:32 與 14:02（GitHub 免費排程可能延後）。只使用已收盤的 K 線。

型態掃描程式（`scanner/`）是期末專題開始前就有的程式；期末階段完成的是五大核心計算與計算說明、驗算實驗室、Excel 驗算、金融知識教室與動畫、部位風險計算機、進階篩選與介面改版。

## 專案結構

| 位置 | 內容 |
|---|---|
| `site/` | 網站（純 HTML／CSS／JavaScript，不需要建置） |
| `scanner/` | 型態掃描程式（Python）與測試 |
| `excel/` | 期末驗算 Excel |
| `scripts/` | 網站測試、公式交叉驗算、發布程式 |
| `seed/` | 第一次部署用的初始資料 |
| `.github/workflows/update.yml` | 定時掃描與發布 |

`main` 分支放程式；`deploy` 分支是「網站＋最新資料」，由 GitHub Actions 自動產生，請不要手動修改。

## 部署

1. 在 GitHub 建立一個 **Public** 的空 repo，把這個資料夾推上 `main` 分支。
2. 到 repo 的 Actions 頁，等「Update site」跑完（約 1 分鐘），會自動出現 `deploy` 分支。
3. Cloudflare → Workers & Pages → Create → Pages → Connect to Git，選這個 repo，設定：

   | 欄位 | 填入 |
   |---|---|
   | Production branch | `deploy` |
   | Framework preset | None |
   | Build command | 留空 |
   | Build output directory | `public` |

4. 部署完成後，到 Pages 專案的 Settings → Builds，把 Preview branch 設成 None（`main` 不需要部署）。
5. 要馬上更新資料：Actions → Update site → Run workflow，選 `crypto` 或 `tw`。
6. 選填：repo 的 Settings → Secrets and variables → Actions → Variables 新增 `SITE_URL`，填網站網址（換成別的網址時才需要），台股清單 Excel 裡的看圖連結就會指向它。

## 本機執行

```bash
# 放入初始資料後預覽網站：http://127.0.0.1:8000/?data=local
mkdir -p site/data && tar -xzf seed/data.tar.gz -C site/data --strip-components=2 public/data
python3 -m http.server 8000 --bind 127.0.0.1 --directory site

# 掃描程式（Python 3.13）
cd scanner
pip install -r requirements.txt
python -m pytest -q
python build_site.py --symbols BTCUSDT,ETHUSDT
python build_site.py --market tw --symbols 2330,2317
```
