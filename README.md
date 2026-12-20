[README.md](https://github.com/user-attachments/files/36610360/README.md)
# Портфолио — лёгкий одностраничник

Чистый HTML + CSS + немного ванильного JS. Без сборщиков, зависимостей и внешних запросов.

## Запуск

Открой `index.html` в браузере или подними статический сервер:

```powershell
python -m http.server 8080
```

Затем `http://localhost:8080/`.

## Что заменить

- `index.html` — имя, текст «Обо мне», проекты, навыки, контакты (`hello@example.com`, Telegram, GitHub).
- `css/style.css` — цвета в блоке `:root` (тёмная тема) и `html[data-theme="light"]` (светлая).
- `js/main.js` — логика темы, мобильного меню и появления секций.

## Возможности

- Светлая и тёмная тема с сохранением выбора в `localStorage`.
- Адаптивная вёрстка: десктоп, планшет, телефон.
- Доступность: `skip-link`, `aria`-атрибуты, поддержка `prefers-reduced-motion`.
- Появление секций при скролле через `IntersectionObserver`.
