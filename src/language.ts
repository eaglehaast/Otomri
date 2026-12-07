const russian = new Map<string, string>([
  ["Play scene", "Воспроизвести всю сцену"],
  ["Pause scene", "Поставить всю сцену на паузу"],
  ["Camera view", "Что попадёт в запись"],
  ["Drag the yellow frame on the scene. Set a key to save this view.", "Двигай жёлтую рамку за край, меняй приближение за угол. «Добавить ключ» запоминает этот вид."],
  ["Camera time", "Время камеры"],
  ["Show group: {0}", "Показать группу: {0}"],
  ["Hide group: {0}", "Скрыть группу: {0}"],
  ["Rain", "Дождь"],
  ["Rain splashes", "Брызги дождя"],
  ["Wind gusts", "Порывы ветра"],
  ["Flying leaves", "Летящие листья"],
  ["Birds in flight", "Птицы в небе"],
  ["Example scene", "Пример сцены"],
  ["Forest", "Лес"],
  ["Hunter", "Охотник"],
  ["Dog", "Собака"],
  ["Open example", "Открыть пример"],
  ["Loading example", "Загружаю пример…"],
  ["Could not open example", "Не удалось открыть пример. Попробуйте ещё раз."],
  ["Select all frames", "Выделить все кадры"],
  ["Arrange frames", "Расставить кадры"],
  ["Background", "Фон"],
  ["Set as background", "Сделать фоном"],
  ["Unset background", "Снять статус фона"],
  ["Record", "● Запись"],
  ["Stop and save recording", "■ Сохранить запись"],
  ["Could not record video", "Не удалось записать видео. Проверьте, поддерживает ли браузер запись с холста."],
  ["Delete selected frames while using a frame track", "Удалить выделенные кадры в активной дорожке"],
  ["+ Add sprite or sequence", "+ Добавить спрайт или последовательность кадров"],
  ["Scene zoom at pointer", "Колесо или прокрутка трекпада над сценой — приблизить или отдалить"],
  ["Reset scene zoom", "Сбросить масштаб сцены"],
  ["Scene / Camera / Animation", "Сцена / Камера / Анимация"],
  ["Timeline", "Шкала времени"],
  ["Keyboard shortcuts", "Горячие клавиши"],
  ["Undo", "Отменить действие"],
  ["Redo", "Повторить отменённое действие"],
  ["Play or pause", "Воспроизвести или поставить на паузу"],
  ["Delete selected groups", "Удалить выбранные группы"],
  ["Close tools or preview", "Закрыть инструменты или предпросмотр"],
  ["Add group", "Добавить группу"],
  ["Rotation (°)", "Поворот (°)"],
  ["Opacity (%)", "Непрозрачность (%)"],
  ["Move only this frame", "Перемещать только этот кадр"],
  ["Frames: {0}", "Кадры: {0}"],
  ["{0} ms", "{0} мс"],
  ["Frame timeline zoom", "Масштаб ленты кадров"],
  ["Shift: select a range · Ctrl/⌘: select frames", "Shift — диапазон · Ctrl/⌘ — отдельные кадры"],
  ["Resize frame {0}", "Изменить длительность кадра {0}"],
  ["Add frames to create a group, or select an existing layer.", "Добавьте кадры, чтобы создать группу, или выберите существующий слой."],
  ["Select group: {0}", "Отметить группу: {0}"],
  ["Play group: {0}", "Воспроизвести группу: {0}"],
  ["Pause group: {0}", "Поставить группу на паузу: {0}"],
  ["Add layer", "Добавить слой"],
  ["Frames ({0})", "Кадры ({0})"],
  ["Group name", "Название группы"],
  ["Previous frame", "Предыдущий кадр"],
  ["Next frame", "Следующий кадр"],
  ["Show frame: {0}", "Показать кадр: {0}"],
  ["Animation techniques","Способы анимации"],
  ["Cutout Animation","Перекладная анимация"],
  ["← Main Menu","← Главное меню"],
  ["Add Image","Добавить изображение"],
  ["Duplicate","Дублировать"],
  ["Save Project","Сохранить проект"],
  ["Load Project","Открыть проект"],
  ["Preview","Предпросмотр"],
  ["Exit Preview","Выйти из предпросмотра"],
  ["Workspace mode","Режим работы"],
  ["Scene","Сцена"],
  ["Camera","Камера"],
  ["Animation","Анимация"],
  ["Play","Воспроизвести"],
  ["Pause","Пауза"],
  ["Stop","Остановить"],
  ["Loop","Повтор"],
  ["Duration","Длительность"],
  ["Layers","Слои"],
  ["Rotation","Поворот"],
  ["Rotation angle in degrees","Угол поворота в градусах"],
  ["Reset rotation","Сбросить поворот"],
  ["Opacity","Непрозрачность"],
  ["Opacity in percent (0..100)","Непрозрачность в процентах (0–100)"],
  ["Reset opacity to 100%","Сбросить непрозрачность до 100%"],
  ["Frames","Кадры"],
  ["Select an object in Layers to edit its frames.","Выберите объект в разделе «Слои», чтобы редактировать его кадры."],
  ["Loop sequence","Повторять последовательность"],
  ["Add Frame","Добавить кадр"],
  ["Position Keyframes","Ключи положения"],
  ["Add Keyframe","Добавить ключ"],
  ["No keyframes yet. Add one at the current time.","Ключей пока нет. Добавьте ключ в текущий момент времени."],
  ["Loop track","Повторять дорожку"],
  ["Camera Keyframes","Ключи камеры"],
  ["Camera animation applies to the scene, not an object.","Анимация камеры действует на всю сцену."],
  ["Add Camera Position Key","Добавить ключ положения камеры"],
  ["Add Camera Zoom Key","Добавить ключ масштаба камеры"],
  ["Rotation Keyframes","Ключи поворота"],
  ["Add Rotation Key","Добавить ключ поворота"],
  ["No rotation keyframes yet. Add one at the current time.","Ключей поворота пока нет. Добавьте ключ в текущий момент времени."],
  ["Scale Keyframes","Ключи масштаба"],
  ["Add Scale Key","Добавить ключ масштаба"],
  ["No scale keyframes yet. Add one at the current time.","Ключей масштаба пока нет. Добавьте ключ в текущий момент времени."],
  ["Opacity Keyframes","Ключи непрозрачности"],
  ["Add Opacity Key","Добавить ключ непрозрачности"],
  ["No opacity keyframes yet. Add one at the current time.","Ключей непрозрачности пока нет. Добавьте ключ в текущий момент времени."],
  ["Remove camera keyframe","Удалить ключ положения камеры"],
  ["Camera zoom at this keyframe (% of base fit)","Масштаб камеры в этом ключе (% от исходного)"],
  ["Remove camera zoom keyframe","Удалить ключ масштаба камеры"],
  ["Remove keyframe","Удалить ключ"],
  ["Rotation angle at this keyframe (degrees)","Угол поворота в этом ключе (в градусах)"],
  ["Remove rotation keyframe","Удалить ключ поворота"],
  ["Scale at this keyframe (% of base size)","Масштаб в этом ключе (% от исходного размера)"],
  ["Remove scale keyframe","Удалить ключ масштаба"],
  ["Opacity at this keyframe (0..100 percent)","Непрозрачность в этом ключе (0–100 %)"],
  ["Remove opacity keyframe","Удалить ключ непрозрачности"],
  ["Duration (ms)","Длительность (мс)"],
  ["ms","мс"],
  ["Remove frame","Удалить кадр"],
  ["Camera center {0} (scene units)","Центр камеры по {0} (в единицах сцены)"],
  ["Keyframe {0} (scene units)","Координата {0} ключа (в единицах сцены)"],
  ["Offset {0} (scene units)","Смещение по {0} (в единицах сцены)"],
  ["{0}s","{0} с"],
  ["{0} frame(s) · {1} ms cycle","Кадров: {0} · цикл: {1} мс"],
  ["Could not load project: {0}","Не удалось открыть проект: {0}"],
  ["Keyframe at {0}s","Ключ на {0} с"],
  ["Rotation {0}° at {1}s","Поворот {0}° на {1} с"],
  ["Scale {0}% at {1}s","Масштаб {0}% на {1} с"],
  ["Opacity {0}% at {1}s","Непрозрачность {0}% на {1} с"],
  ["Language","Язык"],
  ["The file is not valid JSON.","Некорректный формат файла проекта."],
  ["Could not read the selected file.","Не удалось прочитать выбранный файл."],
  ["Scene and frame sizes must be positive.","Размеры сцены и кадра должны быть больше нуля."],
  ["Camera zoom must be positive.","Масштаб камеры должен быть больше нуля."],
  ["Animation duration must be positive.","Длительность анимации должна быть больше нуля."],
]);

type Language = "ru" | "en";
type Attribute = "textContent" | "title" | "aria-label";
type Value = string | number;

const languageKey = "otomri.language";
const bindings = new WeakMap<HTMLElement, Map<Attribute, () => string>>();

function savedLanguage(): Language {
  try {
    return localStorage.getItem(languageKey) === "en" ? "en" : "ru";
  } catch {
    return "ru";
  }
}

let language = savedLanguage();
document.documentElement.lang = language;

export function translate(message: string, ...values: Value[]): string {
  const pattern = language === "ru" ? russian.get(message) ?? message : message;
  return pattern.replace(/\{(\d+)\}/g, (placeholder, index) => String(values[Number(index)] ?? placeholder));
}

function apply(element: HTMLElement, attribute: Attribute, value: string): void {
  if (attribute === "textContent") element.textContent = value;
  else element.setAttribute(attribute, value);
}

export function localize(
  element: HTMLElement,
  attribute: Attribute,
  message: string,
  ...values: Value[]
): void {
  let attributes = bindings.get(element);
  if (!attributes) {
    attributes = new Map();
    bindings.set(element, attributes);
    element.dataset.localized = "";
  }
  const render = () => translate(message, ...values);
  attributes.set(attribute, render);
  apply(element, attribute, render());
}

export function createLanguageSwitcher(): HTMLSelectElement {
  const select = document.createElement("select");
  select.className = "language-switcher";
  localize(select, "aria-label", "Language");
  for (const [value, label] of [["ru", "Русский"], ["en", "English"]]) {
    const option = new Option(label, value);
    option.lang = value;
    select.add(option);
  }
  select.value = language;
  select.addEventListener("change", () => {
    language = select.value === "en" ? "en" : "ru";
    document.documentElement.lang = language;
    try {
      localStorage.setItem(languageKey, language);
    } catch {
      return refreshTranslations();
    }
    refreshTranslations();
  });
  return select;
}

function refreshTranslations(): void {
  for (const element of document.querySelectorAll<HTMLElement>("[data-localized]")) {
    bindings.get(element)?.forEach((render, attribute) => apply(element, attribute, render()));
  }
}
