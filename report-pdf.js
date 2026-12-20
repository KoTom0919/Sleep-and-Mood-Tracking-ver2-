// A4 pages rendered locally so Japanese glyphs use the same fonts as the preview.
async function buildReportPdf(root, signal) {
    const canvas = document.createElement("canvas");
    canvas.width = 1588;
    canvas.height = 2246;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.scale(2, 2);
    const pages = [];
    const navy = "#19365f";
    const period = root.querySelector(".report-list > p").textContent;
    const font = (size, bold = false) => {
        ctx.font = (bold ? "bold " : "") + size + "px sans-serif";
    };
    function text(value, x, y, color = navy) {
        ctx.fillStyle = color;
        ctx.fillText(value, x, y);
    }
    function start(title) {
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, 794, 1123);
        font(23, true);
        text(title, 32, 51);
        font(14);
        text(period, 32, 79);
        text(String(pages.length + 1), 730, 1096);
    }
    async function finish() {
        signal.throwIfAborted();
        const image = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.94));
        if (!image) throw new Error("Image encoding failed");
        pages.push(image);
    }
    function wrap(value, width) {
        const lines = [];
        let line = "";
        for (const ch of value.replace(/\r\n?/g, "\n")) {
            if (ch === "\n" || ctx.measureText(line + ch).width > width - 8) {
                lines.push(line);
                line = "";
            }
            if (ch !== "\n") line += ch;
        }
        lines.push(line);
        return lines;
    }
    const table = root.querySelector(".records-table");
    const headers = Array.from(table.tHead.rows[0].cells, c => c.textContent.trim());
    const memo = !!table.querySelector(".memo-column");
    const end = headers.length - Number(memo);
    const rows = Array.from(table.tBodies[0].rows);
    try {
        // Repeat date and sleep columns when a wide checklist needs several sheets.
        for (let first = 6; first < end || first === 6; first += 5) {
            const ids = [0, 1, 2, 3, 4, 5];
            for (let i = first; i < Math.min(first + 5, end); i++) ids.push(i);
            if (memo && first === 6) ids.push(end);
            const widths = [92, 62, 62, 76, 84, 42];
            const extra = Math.min(5, end - first);
            const memoWidth = memo && first === 6 ? (extra > 3 ? 112 : 180) : 0;
            for (let i = 0; i < extra; i++) widths.push((312 - memoWidth) / extra);
            if (memoWidth) widths.push(extra ? memoWidth : 312);
            if (!extra && !memoWidth) widths[4] += 312;
            let y;
            function draw(lines, count, head) {
                const height = count * 17 + 12;
                let x = 32;
                lines.forEach((cell, i) => {
                    ctx.fillStyle = head ? navy : "#f3f7fc";
                    ctx.fillRect(x, y, widths[i] - 1, height - 1);
                    cell.forEach((v, n) => text(v, x + 4, y + 18 + n * 17, head ? "#fff" : "#172b40"));
                    x += widths[i];
                });
                y += height;
            }
            function next() {
                start("睡眠・体調記録　一覧");
                y = 100;
                font(12, true);
                const labels = ids.map((id, i) => wrap(headers[id], widths[i]));
                const count = Math.max(...labels.map(v => v.length));
                if (count > 40) throw new Error("Heading too long");
                draw(labels, count, true);
                font(12);
            }
            next();
            if (!rows.length) text("指定した期間に記録はありません", 32, y + 30);
            for (const row of rows) {
                const lines = ids.map((id, i) => wrap(row.cells[id].textContent, widths[i]));
                let remaining = Math.max(...lines.map(v => v.length));
                while (remaining) {
                    if (y + 12 + Math.min(remaining, 8) * 17 > 1068) {
                        await finish();
                        next();
                    }
                    const count = Math.min(remaining, Math.floor((1068 - y - 12) / 17));
                    const chunk = lines.map(v => v.splice(0, count));
                    if (!chunk[0].length) chunk[0] = [row.cells[0].textContent];
                    draw(chunk, count, false);
                    remaining -= count;
                }
            }
            await finish();
        }
        start("睡眠・体調記録　推移");
        const images = root.querySelectorAll(".print-chart-image");
        if (images.length !== 3) throw new Error("Missing chart");
        images.forEach((img, i) => {
            font(17, true);
            text(img.alt, 53, 117 + 323 * i);
            ctx.drawImage(img, 62, 130 + 323 * i, 670, 282);
        });
        await finish();
        return assembleReportPages(pages);
    } finally {
        canvas.width = canvas.height = 0;
    }
}

// One JPEG image per page. Count binary stream bytes, including all line breaks.
function assembleReportPages(pages) {
    const parts = [];
    const offsets = [0];
    let position = 0;
    function append(data) {
        parts.push(data);
        position += typeof data === "string" ? data.length : data.size;
    }
    function object(id, body, stream) {
        offsets[id] = position;
        append(id + " 0 obj\n<<" + body);
        if (stream) {
            append(" /Length " + stream.size + ">>\nstream\n");
            append(stream);
            append("\nendstream");
        } else append(">>");
        append("\nendobj\n");
    }
    append("%PDF-1.4\n");
    object(1, "/Type /Catalog /Pages 2 0 R");
    const kids = pages.map((_, i) => (3 + i * 3) + " 0 R").join(" ");
    object(2, "/Type /Pages /Kids [" + kids + "] /Count " + pages.length);
    pages.forEach((image, i) => {
        const id = 3 + i * 3;
        object(id, "/Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] " +
            "/Resources << /XObject << /Img " + (id + 1) + " 0 R >> >> /Contents " + (id + 2) + " 0 R");
        object(id + 1, "/Type /XObject /Subtype /Image /Width 1588 /Height 2246 " +
            "/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode", image);
        object(id + 2, "", new Blob(["q 595.28 0 0 841.89 0 0 cm /Img Do Q"]));
    });
    const xref = position;
    append("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
    for (const offset of offsets.slice(1)) append(String(offset).padStart(10, "0") + " 00000 n \n");
    append("trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
    return new Blob(parts, { type: "application/pdf" });
}
