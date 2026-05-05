const menuToggle = document.getElementById("menuToggle");
const siteNav = document.getElementById("siteNav");
const toast = document.getElementById("toast");
const toastTrigger = document.querySelector(".toast-trigger");
const navLinks = [...document.querySelectorAll(".site-nav a[href^='#']")];
const sectionIds = ["programs", "outcomes", "mentors", "faq", "apply"];
const observedSections = sectionIds
  .map((id) => document.getElementById(id))
  .filter(Boolean);

function showToast(message) {
  if (!toast) {
    return;
  }

  toast.textContent = message;
  toast.classList.add("show");

  window.clearTimeout(showToast.timeoutId);
  showToast.timeoutId = window.setTimeout(() => {
    toast.classList.remove("show");
  }, 2500);
}

if (menuToggle && siteNav) {
  menuToggle.addEventListener("click", () => {
    siteNav.classList.toggle("open");
  });
}

for (const link of navLinks) {
  link.addEventListener("click", () => {
    siteNav?.classList.remove("open");
  });
}

if (toastTrigger) {
  toastTrigger.addEventListener("click", () => {
    showToast("Demo CTA clicked. In a real product this could open a booking form.");
  });
}

const observer = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) {
        continue;
      }

      const activeId = entry.target.id;

      for (const link of navLinks) {
        const matches = link.getAttribute("href") === `#${activeId}`;
        link.classList.toggle("active", matches);
      }
    }
  },
  {
    threshold: 0.35
  }
);

for (const section of observedSections) {
  observer.observe(section);
}
