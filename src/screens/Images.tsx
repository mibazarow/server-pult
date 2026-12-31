import { useEffect, useRef, useState, type ReactNode } from "react";

import JobPanel from "../components/JobPanel";
import { useGlobalJob } from "../state/job";
import { runImage, runImageImg2Img } from "../lib/api";

const DEFAULT_POSITIVE =
  "masterpiece, best quality, highly detailed, sharp focus, professional lighting, " +
  "realistic anatomy, correct proportions, natural pose";

const DEFAULT_NEGATIVE =
  "low quality, worst quality, blurry, lowres, jpeg artifacts, extra fingers, " +
  "extra limbs, deformed hands, bad anatomy, bad proportions, mutated, disfigured, " +
  "watermark, text, signature, cropped, out of frame";

const DEFAULT_IMG_PROMPT =
  "same composition, keep the main subject, detailed, cinematic lighting, " +
  "high quality, sharp focus, natural colors";

type Size = { label: string; w: number; h: number };
type Group = { group: string; items: Size[] };

const SIZES: Group[] = [
  {
    group: "Квадрат",
    items: [
      { label: "512 × 512", w: 512, h: 512 },
      { label: "640 × 640", w: 640, h: 640 },
      { label: "768 × 768", w: 768, h: 768 },
      { label: "896 × 896", w: 896, h: 896 },
      { label: "1024 × 1024", w: 1024, h: 1024 },
      { label: "1152 × 1152", w: 1152, h: 1152 },
      { label: "1280 × 1280", w: 1280, h: 1280 },
      { label: "1536 × 1536", w: 1536, h: 1536 },
    ],
  },
  {
    group: "Горизонтально",
    items: [
      { label: "1024 × 768", w: 1024, h: 768 },
      { label: "1280 × 1024", w: 1280, h: 1024 },
      { label: "1152 × 896", w: 1152, h: 896 },
      { label: "1344 × 768", w: 1344, h: 768 },
      { label: "1280 × 720", w: 1280, h: 720 },
      { label: "1536 × 864", w: 1536, h: 864 },
    ],
  },
  {
    group: "Вертикально",
    items: [
      { label: "768 × 1024", w: 768, h: 1024 },
      { label: "1024 × 1280", w: 1024, h: 1280 },
      { label: "896 × 1152", w: 896, h: 1152 },
      { label: "768 × 1344", w: 768, h: 1344 },
      { label: "720 × 1280", w: 720, h: 1280 },
      { label: "864 × 1536", w: 864, h: 1536 },
    ],
  },
];

const FLAT: Size[] = SIZES.flatMap((g) => g.items);

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result ?? "");
      resolve(value.includes(",") ? value.split(",")[1] : value);
    };
    reader.onerror = () => reject(new Error("не удалось прочитать файл"));
    reader.readAsDataURL(file);
  });
}

export default function Images() {
  const [mode, setMode] = useState<"text" | "image">("text");
  const [prompt, setPrompt] = useState(DEFAULT_POSITIVE);
  const [negative, setNegative] = useState(DEFAULT_NEGATIVE);
  const [sizeLabel, setSizeLabel] = useState("1024 × 1024");
  const [steps, setSteps] = useState(50);
  const [cfg, setCfg] = useState(4.0);
  const [upscale, setUpscale] = useState(false);
  const [uncensored, setUncensored] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startErr, setStartErr] = useState<string | null>(null);

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageSize, setImageSize] = useState<{ w: number; h: number } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imgPrompt, setImgPrompt] = useState(DEFAULT_IMG_PROMPT);
  const [imgNegative, setImgNegative] = useState(DEFAULT_NEGATIVE);
  const [imgSizeLabel, setImgSizeLabel] = useState("auto");
  const [strength, setStrength] = useState(0.55);
  const [imgSteps, setImgSteps] = useState(30);
  const [imgCfg, setImgCfg] = useState(4.0);
  const [imgUpscale, setImgUpscale] = useState(false);
  const [imgUncensored, setImgUncensored] = useState(false);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { job, saved, error, busy, start, cancel } = useGlobalJob();

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl(null);
      setImageSize(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setPreviewUrl(url);
    const img = new Image();
    img.onload = () => setImageSize({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => setFileErr("не удалось прочитать размеры картинки");
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const autoSize = imageSize
    ? (() => {
        const scale = Math.min(1, 1536 / Math.max(imageSize.w, imageSize.h));
        return {
          w: Math.max(256, Math.round((imageSize.w * scale) / 16) * 16),
          h: Math.max(256, Math.round((imageSize.h * scale) / 16) * 16),
        };
      })()
    : { w: 1024, h: 1024 };

  const imgTarget =
    imgSizeLabel === "auto"
      ? autoSize
      : FLAT.find((x) => x.label === imgSizeLabel) ?? autoSize;

  function toggleUncensored(v: boolean) {
    setUncensored(v);
    if (v) {
      setSteps(8);
      setCfg(1.0);
    } else {
      setSteps(50);
      setCfg(4.0);
    }
  }

  function toggleImgUncensored(v: boolean) {
    setImgUncensored(v);
    if (v) {
      setImgSteps(8);
      setImgCfg(1.0);
    } else {
      setImgSteps(30);
      setImgCfg(4.0);
    }
  }

  function pickFile(file: File | null) {
    setStartErr(null);
    if (!file) {
      setImageFile(null);
      return;
    }
    if (!file.type.startsWith("image/")) {
      setFileErr("Нужен файл изображения: PNG, JPG, WebP.");
      return;
    }
    if (file.size > 24 * 1024 * 1024) {
      setFileErr("Файл больше 24 МБ — выбери картинку поменьше.");
      return;
    }
    setFileErr(null);
    setImageFile(file);
    setImgSizeLabel("auto");
  }

  async function generateText() {
    if (!prompt.trim()) return;
    setStarting(true);
    setStartErr(null);
    try {
      const s = FLAT.find((x) => x.label === sizeLabel) ?? FLAT[4];
      const r = await runImage({
        prompt,
        negative,
        width: s.w,
        height: s.h,
        steps,
        cfg,
        upscale,
        uncensored,
      });
      start(r.job_id);
    } catch (e) {
      setStartErr(String(e));
    } finally {
      setStarting(false);
    }
  }

  async function generateFromImage() {
    if (!imageFile) {
      setStartErr("Сначала выбери картинку.");
      return;
    }
    if (!imgPrompt.trim()) return;
    setStarting(true);
    setStartErr(null);
    try {
      const b64 = await fileToBase64(imageFile);
      const r = await runImageImg2Img({
        imageBase64: b64,
        prompt: imgPrompt,
        negative: imgNegative,
        width: imgTarget.w,
        height: imgTarget.h,
        steps: imgSteps,
        cfg: imgCfg,
        strength,
        upscale: imgUpscale,
        uncensored: imgUncensored,
      });
      start(r.job_id);
    } catch (e) {
      setStartErr(String(e));
    } finally {
      setStarting(false);
    }
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-xl font-semibold mb-1">Картинки</h1>
      <p className="text-sm text-neutral-500 mb-4">
        Z-Image; результат сохраняется в ~/Downloads/generated.
      </p>

      <div className="inline-flex rounded-md border border-neutral-300 p-0.5 mb-5">
        <button
          className={modeBtn(mode === "text")}
          onClick={() => {
            setMode("text");
            setStartErr(null);
          }}
        >
          С нуля
        </button>
        <button
          className={modeBtn(mode === "image")}
          onClick={() => {
            setMode("image");
            setStartErr(null);
          }}
        >
          Из картинки
        </button>
      </div>

      {mode === "text" ? (
        <>
          <label className="block mb-3">
            <div className="text-xs text-neutral-500 mb-1">Позитивный промт</div>
            <textarea
              className={input + " h-28 resize-y"}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <Hint>
              Что нарисовать: сюжет, стиль, детали, освещение. Чем конкретнее — тем
              точнее.
            </Hint>
          </label>

          <label className="block mb-3">
            <div className="text-xs text-neutral-500 mb-1">Негативный промт</div>
            <textarea
              className={input + " h-20 resize-y"}
              value={negative}
              onChange={(e) => setNegative(e.target.value)}
            />
            <Hint>
              Чего не должно быть. Помогает убрать лишние пальцы, деформации рук,
              артефакты и водяные знаки.
            </Hint>
          </label>

          <div className="flex gap-4 flex-wrap items-start">
            <label className="block w-48">
              <div className="text-xs text-neutral-500 mb-1">Размер</div>
              <select
                className={input}
                value={sizeLabel}
                onChange={(e) => setSizeLabel(e.target.value)}
              >
                {SIZES.map((g) => (
                  <optgroup key={g.group} label={g.group}>
                    {g.items.map((s) => (
                      <option key={s.label} value={s.label}>
                        {s.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <Hint>
                Больше размер — выше детализация и дольше генерация. Для персонажа
                бери вертикальный.
              </Hint>
            </label>

            <NumField
              label="Шаги (steps)"
              value={steps}
              onChange={setSteps}
              hint="Число проходов диффузии. Больше — детальнее и дольше. Обычно 25–50."
            />
            <NumField
              label="CFG"
              value={cfg}
              onChange={setCfg}
              step={0.1}
              hint="Насколько строго следовать промту. Выше — точнее, но возможны артефакты. Обычно 3–7."
            />
          </div>

          <label className="flex items-start gap-2 text-sm mt-4">
            <input
              type="checkbox"
              className="mt-1"
              checked={upscale}
              onChange={(e) => setUpscale(e.target.checked)}
            />
            <span>
              SUPIR ×2
              <Hint>
                После генерации увеличит картинку ровно в 2 раза в обе стороны и
                добавит детали. Работает дольше и может слегка менять изображение.
              </Hint>
            </span>
          </label>

          <label className="flex items-start gap-2 text-sm mt-4">
            <input
              type="checkbox"
              className="mt-1"
              checked={uncensored}
              onChange={(e) => toggleUncensored(e.target.checked)}
            />
            <span className={uncensored ? "text-red-700" : ""}>
              Без цензуры (NSFW)
              <Hint>
                Выключает встроенную цензуру Z-Image: аблитерированный текст-энкодер +
                NSFW-модель Z-Image-Turbo. Работает в Turbo-режиме — шаги 8, CFG 1.0;
                негативный промт не действует (пиши всё в позитив). Только законный
                взрослый контент.
              </Hint>
            </span>
          </label>

          <div className="mt-5">
            <button
              className={btnPrimary}
              onClick={generateText}
              disabled={starting || busy}
            >
              {busy ? "Генерация…" : "Генерировать"}
            </button>
          </div>
        </>
      ) : (
        <>
          <div
            className={
              "rounded-lg border-2 border-dashed p-4 mb-3 " +
              (previewUrl
                ? "border-neutral-300"
                : "border-neutral-300 bg-neutral-50 hover:border-sky-400")
            }
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pickFile(e.dataTransfer.files?.[0] ?? null);
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
            />
            {previewUrl ? (
              <div className="flex items-center gap-4">
                <img
                  src={previewUrl}
                  alt="Исходник"
                  className="h-28 w-28 rounded-md object-cover border border-neutral-200"
                />
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">
                    {imageFile?.name}
                  </div>
                  <div className="text-xs text-neutral-500 mt-1">
                    {imageSize
                      ? `${imageSize.w} × ${imageSize.h} px → ${imgTarget.w} × ${imgTarget.h}`
                      : "читаю размер…"}
                  </div>
                  <button
                    className="mt-2 text-xs text-sky-700 hover:underline"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Выбрать другую
                  </button>
                </div>
              </div>
            ) : (
              <button
                className="w-full py-6 text-sm text-neutral-500"
                onClick={() => fileInputRef.current?.click()}
              >
                Перетащи картинку сюда или нажми, чтобы выбрать
                <div className="text-[11px] text-neutral-400 mt-1">
                  PNG, JPG или WebP, до 24 МБ
                </div>
              </button>
            )}
          </div>
          {fileErr && <div className="mb-3 text-sm text-red-600">✗ {fileErr}</div>}

          <label className="block mb-3">
            <div className="text-xs text-neutral-500 mb-1">
              Что должно получиться
            </div>
            <textarea
              className={input + " h-24 resize-y"}
              value={imgPrompt}
              onChange={(e) => setImgPrompt(e.target.value)}
            />
            <Hint>
              Опиши результат. Исходник задаёт композицию; меняй стиль, свет, детали,
              фон. Для правки «как есть» оставь промт спокойным.
            </Hint>
          </label>

          <label className="block mb-3">
            <div className="text-xs text-neutral-500 mb-1">Негативный промт</div>
            <textarea
              className={input + " h-16 resize-y"}
              value={imgNegative}
              onChange={(e) => setImgNegative(e.target.value)}
            />
          </label>

          <div className="mb-4">
            <div className="flex items-baseline justify-between mb-1">
              <div className="text-xs text-neutral-500">Сила изменения</div>
              <div className="text-xs font-medium tabular-nums">
                {Math.round(strength * 100)}%
              </div>
            </div>
            <input
              type="range"
              min={0.2}
              max={0.9}
              step={0.05}
              value={strength}
              onChange={(e) => setStrength(Number(e.target.value))}
              className="w-full accent-sky-600"
            />
            <div className="flex justify-between text-[11px] text-neutral-400 mt-1">
              <span>Лёгкая стилизация</span>
              <span>Сильная переделка</span>
            </div>
            <Hint>
              35–45% — аккуратно перекрасить; 50–65% — сменить стиль, сохранив
              сюжет; 70%+ — почти новая картинка по мотивам исходника.
            </Hint>
          </div>

          <label className="block w-56 mb-4">
            <div className="text-xs text-neutral-500 mb-1">Размер результата</div>
            <select
              className={input}
              value={imgSizeLabel}
              onChange={(e) => setImgSizeLabel(e.target.value)}
            >
              <option value="auto">
                Как у исходника ({autoSize.w} × {autoSize.h})
              </option>
              {SIZES.map((g) => (
                <optgroup key={g.group} label={g.group}>
                  {g.items.map((s) => (
                    <option key={s.label} value={s.label}>
                      {s.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <Hint>
              «Как у исходника» сохраняет пропорции. Другой размер может растянуть
              картинку.
            </Hint>
          </label>

          <details className="rounded-md border border-neutral-200 p-3">
            <summary className="cursor-pointer text-sm text-neutral-600">
              Дополнительно: шаги, CFG, SUPIR
            </summary>
            <div className="flex gap-4 flex-wrap items-start mt-3">
              <NumField
                label="Шаги (steps)"
                value={imgSteps}
                onChange={setImgSteps}
                disabled={imgUncensored}
                hint={imgUncensored ? "В NSFW-режиме всегда 8." : "Обычно 25–40. Больше — дольше и чуть детальнее."}
              />
              <NumField
                label="CFG"
                value={imgCfg}
                onChange={setImgCfg}
                step={0.1}
                disabled={imgUncensored}
                hint={imgUncensored ? "В NSFW-режиме всегда 1.0." : "Насколько строго следовать промту. Обычно 3–7."}
              />
            </div>
            <label className="flex items-start gap-2 text-sm mt-3">
              <input
                type="checkbox"
                className="mt-1"
                checked={imgUncensored}
                onChange={(e) => toggleImgUncensored(e.target.checked)}
              />
              <span className={imgUncensored ? "text-red-700" : ""}>
                Без цензуры (NSFW)
                <Hint>
                  NSFW-трансформер + аблитерированный текст-энкодер. Работает в
                  Turbo-режиме: шаги 8, CFG 1.0; негативный промт почти не действует.
                  Только законный взрослый контент.
                </Hint>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm mt-3">
              <input
                type="checkbox"
                className="mt-1"
                checked={imgUpscale}
                onChange={(e) => setImgUpscale(e.target.checked)}
              />
              <span>
                SUPIR ×2
                <Hint>
                  Увеличит результат в 2 раза после img2img. Дольше и может слегка
                  изменить картинку.
                </Hint>
              </span>
            </label>
          </details>

          <div className="mt-5">
            <button
              className={btnPrimary}
              onClick={generateFromImage}
              disabled={starting || busy || !imageFile || !imageSize}
            >
              {busy ? "Генерация…" : "Переделать картинку"}
            </button>
          </div>
        </>
      )}

      {startErr && <div className="mt-3 text-sm text-red-600">✗ {startErr}</div>}

      <JobPanel job={job} saved={saved} error={error} busy={busy} onCancel={cancel} />
    </div>
  );
}

function NumField({
  label,
  value,
  onChange,
  step = 1,
  hint,
  disabled = false,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
  hint?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className="block w-40">
      <div className="text-xs text-neutral-500 mb-1">{label}</div>
      <input
        className={input}
        type="number"
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint && <Hint>{hint}</Hint>}
    </label>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return <div className="text-[11px] leading-snug text-neutral-400 mt-1">{children}</div>;
}

const input =
  "w-full rounded-md bg-white border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none focus:border-sky-500";
const btnPrimary =
  "rounded-md px-4 py-2 text-sm bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50";
const modeBtn = (active: boolean) =>
  "rounded px-3 py-1.5 text-sm transition-colors " +
  (active ? "bg-sky-600 text-white" : "text-neutral-600 hover:bg-neutral-100");