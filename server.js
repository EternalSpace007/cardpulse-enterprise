const express = require('express');
const multer = require('multer');
const OpenAI = require('openai');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const upload = multer({ dest: 'uploads/' });

app.use(cors());
app.use(express.json());

// 關鍵設定：讓後端伺服器能夠對外提供 public 資料夾中的前端網頁檔案
app.use(express.static(path.join(__dirname, 'public')));

const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY || 'YOUR_OPENAI_API_KEY'
});

let storedCards = new Map();

app.post('/api/scan-card', upload.single('cardImage'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, error: '未上傳名片圖片檔案' });
        }

        const filePath = req.file.path;
        const imageBuffer = fs.readFileSync(filePath);
        const base64Image = imageBuffer.toString('base64');

        const response = await openai.chat.completions.create({
            model: "gpt-4o",
            messages: [
                {
                    role: "system",
                    content: "你是一個專業的名片辨識 AI。請從圖片中提取以下欄位，並僅回傳嚴格的 JSON 格式：name（姓名）, company（公司）, title（職稱）, phone（電話）, email（電子郵件）, address（地址）。若找不到該欄位請填空字串。"
                },
                {
                    role: "user",
                    content: [
                        { type: "text", text: "請解析這張名片：" },
                        {
                            type: "image_url",
                            image_url: {
                                url: `data:image/jpeg;base64,${base64Image}`
                            }
                        }
                    ]
                }
            ],
            response_format: { type: "json_object" }
        });

        fs.unlinkSync(filePath);

        const parsedData = JSON.parse(response.choices[0].message.content);
        const cardId = Date.now().toString();

        // 預設加上初始備忘錄與部門
        const cardFullData = {
            ...parsedData,
            memo: '尚未填寫洽談備忘錄',
            department: '核心業務部'
        };

        storedCards.set(cardId, cardFullData);

        res.json({
            success: true,
            data: {
                id: cardId,
                ...cardFullData
            }
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, error: 'AI 辨識過程發生錯誤' });
    }
});

app.get('/api/download-vcard/:id', (req, res) => {
    const cardId = req.params.id;
    const card = storedCards.get(cardId);

    if (!card) {
        return res.status(404).send('找不到該名片資料');
    }

    const vcardData = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${card.name || ''}`,
        `ORG:${card.company || ''}`,
        `TITLE:${card.title || ''}`,
        `TEL;TYPE=CELL:${card.phone || ''}`,
        `EMAIL:${card.email || ''}`,
        `ADR:;;${card.address || ''};;;;`,
        'END:VCARD'
    ].join('\r\n');

    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(card.name || 'contact')}.vcf"`);
    res.send(vcardData);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`後端伺服器已啟動，監聽連接埠：${PORT}`);
});