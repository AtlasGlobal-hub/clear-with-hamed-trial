const root = document.documentElement;
const languageToggle = document.getElementById("languageToggle");
const menuToggle = document.getElementById("menuToggle");
const mobileMenu = document.getElementById("mobileMenu");
const previewStatus = document.getElementById("previewStatus");
const audienceButtons = document.querySelectorAll("[data-audience]");
const audienceContext = document.getElementById("audienceContext");
const audiencePrimary = document.getElementById("audiencePrimary");

let language = "en";
let audience = "institutions";

const pageMetadata = {
  en: {
    title: "Bayan Learning Advisory | Curriculum, Assessment & Digital Learning",
    description: "Bilingual curriculum, assessment and digital learning consultancy for education providers and educators, led by Dr Hamed Al-Tairi.",
    switchLabel: "Switch to Arabic",
    menuOpen: "Open navigation menu",
    menuClose: "Close navigation menu"
  },
  ar: {
    title: "بيان للاستشارات التعليمية | المناهج والتقويم والتعلم الرقمي",
    description: "استشارات ثنائية اللغة في المناهج والتقويم والتعلم الرقمي للمؤسسات التعليمية والمعلمين، بإشراف د. حامد الطيري.",
    switchLabel: "انتقل إلى الإنجليزية",
    menuOpen: "افتح قائمة التنقل",
    menuClose: "أغلق قائمة التنقل"
  }
};

function readStoredLanguage() {
  try {
    return window.localStorage.getItem("bayan-language");
  } catch {
    return null;
  }
}

function saveStoredLanguage(value) {
  try {
    window.localStorage.setItem("bayan-language", value);
  } catch {
    // Language switching remains available when browser storage is blocked.
  }
}

function closeMenu({ returnFocus = false } = {}) {
  mobileMenu.hidden = true;
  menuToggle.setAttribute("aria-expanded", "false");
  document.body.classList.remove("menu-open");
  menuToggle.setAttribute("aria-label", pageMetadata[language].menuOpen);
  if (returnFocus) menuToggle.focus();
}

function setAudience(nextAudience) {
  audience = nextAudience === "educators" ? "educators" : "institutions";
  const languageSuffix = language === "ar" ? "Ar" : "En";

  audienceButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.audience === audience));
  });

  audienceContext.textContent = audienceContext.dataset[`${audience}${languageSuffix}`];
  audiencePrimary.textContent = audiencePrimary.dataset[`${audience}${languageSuffix}`];
  audiencePrimary.href = audience === "educators" ? "#clinics" : "#institutional";
}

function setLanguage(nextLanguage, { updateUrl = true } = {}) {
  language = nextLanguage === "ar" ? "ar" : "en";
  const isArabic = language === "ar";

  root.lang = language;
  root.dir = isArabic ? "rtl" : "ltr";

  document.querySelectorAll("[data-en][data-ar]").forEach((element) => {
    const translated = element.dataset[language];
    if (element.hasAttribute("data-html")) element.innerHTML = translated;
    else element.textContent = translated;
  });

  document.querySelectorAll("[data-aria-en][data-aria-ar]").forEach((element) => {
    element.setAttribute("aria-label", element.dataset[`aria${isArabic ? "Ar" : "En"}`]);
  });

  languageToggle.querySelector("span").textContent = isArabic ? "English" : "العربية";
  languageToggle.setAttribute("aria-label", pageMetadata[language].switchLabel);
  document.title = pageMetadata[language].title;
  document.querySelector('meta[name="description"]').setAttribute("content", pageMetadata[language].description);
  document.querySelector('meta[property="og:title"]').setAttribute("content", pageMetadata[language].title);
  document.querySelector('meta[property="og:description"]').setAttribute("content", pageMetadata[language].description);

  saveStoredLanguage(language);
  previewStatus.textContent = "";
  setAudience(audience);
  closeMenu();

  if (updateUrl) {
    const url = new URL(window.location.href);
    if (isArabic) url.searchParams.set("lang", "ar");
    else url.searchParams.delete("lang");
    history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }
}

languageToggle.addEventListener("click", () => {
  if (root.dataset.staticLanguage) {
    window.location.href = new URL(language === "en" ? "../ar/" : "../en/", window.location.href).href;
    return;
  }
  setLanguage(language === "en" ? "ar" : "en");
});

audienceButtons.forEach((button) => {
  button.addEventListener("click", () => setAudience(button.dataset.audience));
});

menuToggle.addEventListener("click", () => {
  const isOpening = menuToggle.getAttribute("aria-expanded") !== "true";
  mobileMenu.hidden = !isOpening;
  menuToggle.setAttribute("aria-expanded", String(isOpening));
  menuToggle.setAttribute("aria-label", isOpening ? pageMetadata[language].menuClose : pageMetadata[language].menuOpen);
  document.body.classList.toggle("menu-open", isOpening);
  if (isOpening) mobileMenu.querySelector("a").focus();
});

mobileMenu.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => closeMenu());
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menuToggle.getAttribute("aria-expanded") === "true") {
    closeMenu({ returnFocus: true });
  }
});

document.querySelectorAll(".preview-button").forEach((button) => {
  button.addEventListener("click", () => {
    previewStatus.textContent = button.dataset[`previewMessage${language === "ar" ? "Ar" : "En"}`];
    previewStatus.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
});

const queryLanguage = new URLSearchParams(window.location.search).get("lang");
const storedLanguage = readStoredLanguage();
const routeLanguage = root.dataset.staticLanguage;
const initialLanguage = queryLanguage === "ar" || (!queryLanguage && (routeLanguage === "ar" || (!routeLanguage && storedLanguage === "ar"))) ? "ar" : "en";
setLanguage(initialLanguage, { updateUrl: false });
document.getElementById("year").textContent = new Date().getFullYear();
