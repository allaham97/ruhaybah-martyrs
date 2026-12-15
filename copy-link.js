document.addEventListener("DOMContentLoaded", () => {
  const btn = document.getElementById("copyBtn");
  if (!btn) return;

  btn.addEventListener("click", () => {
    const url = "https://survey.arruhaybah.com/martyr";
    navigator.clipboard.writeText(url).then(() => {
      btn.textContent = "تم نسخ الرابط بنجاح ✓";
      setTimeout(() => {
        btn.textContent = "نسخ رابط الاستبيان";
      }, 2500);
    });
  });
});
