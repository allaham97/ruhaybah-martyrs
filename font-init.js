(function () {
  try {
    var savedScale = localStorage.getItem("ruhaybah_font_scale");
    if (savedScale === "md" || savedScale === "lg") {
      document.documentElement.setAttribute("data-font-scale", savedScale);
    }
  } catch (e) {}
})();
