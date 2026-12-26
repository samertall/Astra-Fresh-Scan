const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const api = async (action, data) => {
  const opt =
    data === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        };
  const r = await fetch("/api/app?action=" + encodeURIComponent(action), opt);
  const j = await r
    .json()
    .catch(() => ({ error: "Service temporarily unavailable." }));
  if (!r.ok) throw new Error(j.error || "Request failed.");
  return j;
};
const el = (tag, cls, txt) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt !== undefined) e.textContent = txt;
  return e;
};
const status = $("#scan-message"),
  dialog = $("#dialog"),
  body = $("#dialog-body");
let config = {},
  user = null,
  mode = "group",
  image = null,
  busy = false;
const announce = (msg, error = false) => {
  status.textContent = msg;
  status.classList.toggle("error", error);
};
const showDialog = (title, copy) => {
  body.replaceChildren(el("h2", "dialog-title", title), el("p", "", copy));
  if (!dialog.open) dialog.showModal();
  return body;
};
const button = (label, cls, fn) => {
  const b = el("button", "button " + cls, label);
  b.type = "button";
  b.addEventListener("click", fn);
  return b;
};
const close = () => dialog.close();
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) close();
});
const theme = $("#theme");
function updateTheme() {
  const t = localStorage.getItem("astra-theme") || "light";
  document.documentElement.dataset.theme = t;
  theme.textContent = t === "dark" ? "☀︎" : "☾";
}
updateTheme();
theme.onclick = () => {
  localStorage.setItem(
    "astra-theme",
    document.documentElement.dataset.theme === "dark" ? "light" : "dark",
  );
  updateTheme();
};
$(".menu-btn").onclick = () => {
  const open = $(".navlinks").classList.toggle("open");
  $(".menu-btn").setAttribute("aria-expanded", open);
};
$$(".navlinks a").forEach(
  (a) =>
    (a.onclick = () => {
      $(".navlinks").classList.remove("open");
      $(".menu-btn").setAttribute("aria-expanded", "false");
    }),
);
async function refresh() {
  try {
    const s = await api("status");
    config = s;
    user = s.user || null;
    const available =
      !!s.payments && Object.values(s.paymentMethods || {}).some(Boolean);
    for (const b of $$(".buy")) {
      b.disabled = !available;
      b.textContent = available
        ? "Get " +
          (b.dataset.pack === "market" ? "Market Pack" : "Fresh Family")
        : "Coming soon";
    }
    $(".free-note").lastChild.textContent = user
      ? " " +
        user.credits +
        " scan" +
        (user.credits === 1 ? "" : "s") +
        " available"
      : " First scan free with a verified account · No card needed";
    $(".intro-actions a").lastChild.textContent = user
      ? " Scan produce"
      : " Start a free scan";
    $("#account-btn").textContent = user ? "Account" : "Sign in";
    $("#credit-label").textContent = user
      ? user.credits + " scan" + (user.credits === 1 ? "" : "s")
      : "1 free scan";
    $("#payment-status").textContent = available
      ? "One-time checkout. Credits are added after payment is confirmed."
      : "Paid packs are coming soon. You can still use your free scan.";
    if (image && !busy)
      scanBtn.textContent = user ? "Analyze produce" : "Continue to sign in";
    if (!s.live)
      announce(
        "Live AI scanning is not activated yet. You can upload a photo or explore the free example report.",
      );
    else if (!user) announce("Sign in to claim your first free scan.");
    else
      announce(
        user.credits
          ? "Ready for your next scan."
          : "No scans remaining. Choose a scan pack.",
      );
  } catch {
    announce("Service unavailable. Sample report is still available.", true);
  }
}
refresh();
function authDialog(signup = false) {
  if (user) {
    const root = showDialog(
      "Your account",
      user.email + " · " + user.credits + " scan credits",
    );
    const a = el("div", "dialog-actions");
    a.append(
      button("Sign out", "secondary", async () => {
        try {
          await api("logout", {});
          close();
          await refresh();
        } catch (e) {
          a.append(el("p", "status-line error", e.message));
        }
      }),
      button("Close", "primary", close),
    );
    root.append(a);
    return;
  }
  if (!config.accounts) {
    const root = showDialog(
      "Accounts coming soon",
      "Account verification and scan credits will be enabled when the secure database is configured. Explore the example report now, without signing in.",
    );
    const a = el("div", "dialog-actions");
    a.append(
      button("View example", "primary", () => {
        close();
        sample();
      }),
    );
    root.append(a);
    return;
  }
  const root = showDialog(
    signup ? "Claim your free scan" : "Welcome back",
    signup
      ? "Create a verified account to claim one free live scan."
      : "Sign in to access your scan credits.",
  );
  const f = el("form", "dialog-form");
  const email = el("input");
  email.type = "email";
  email.required = true;
  email.autocomplete = "email";
  email.placeholder = "you@example.com";
  const password = el("input");
  password.type = "password";
  password.minLength = 8;
  password.required = true;
  password.autocomplete = signup ? "new-password" : "current-password";
  password.placeholder = "At least 8 characters";
  const l1 = el("label", "", "Email");
  l1.append(email);
  const l2 = el("label", "", "Password");
  l2.append(password);
  const submit = el(
    "button",
    "button primary",
    signup ? "Create free account" : "Sign in",
  );
  submit.type = "submit";
  const msg = el("p", "status-line", "");
  msg.setAttribute("role", "status");
  const toggle = button(
    signup ? "Already have an account? Sign in" : "New here? Create account",
    "secondary",
    () => authDialog(!signup),
  );
  f.append(l1, l2, submit, msg, toggle);
  root.append(f);
  f.onsubmit = async (e) => {
    e.preventDefault();
    submit.disabled = true;
    msg.textContent = "Please wait…";
    try {
      const r = await api(signup ? "signup" : "login", {
        email: email.value,
        password: password.value,
      });
      if (r.confirmation) {
        msg.textContent =
          "Check your inbox to verify your email, then return to sign in.";
        return;
      }
      close();
      await refresh();
    } catch (e) {
      msg.textContent = e.message;
      msg.className = "status-line error";
    } finally {
      submit.disabled = false;
    }
  };
}
$("#account-btn").onclick = () => authDialog(false);
$$(".mode").forEach(
  (b) =>
    (b.onclick = () => {
      mode = b.dataset.mode;
      $$(".mode").forEach((x) => {
        x.classList.toggle("selected", x === b);
        x.setAttribute("aria-pressed", String(x === b));
      });
      $("#upload-placeholder strong").textContent =
        mode === "group"
          ? "Choose a produce photo"
          : "Choose a photo of one item";
    }),
);
const days = $("#days");
days.oninput = () =>
  ($("#day-label").textContent =
    days.value === "0"
      ? "Today"
      : days.value === "1"
        ? "Tomorrow"
        : days.value + " days");
const drop = $("#drop"),
  preview = $("#preview"),
  file = $("#file"),
  camera = $("#camera"),
  scanBtn = $("#scan-btn");
function resetImage() {
  image = null;
  preview.removeAttribute("src");
  preview.hidden = true;
  $("#upload-placeholder").hidden = false;
  $("#clear").hidden = true;
  file.value = "";
  camera.value = "";
  scanBtn.disabled = true;
  scanBtn.textContent = "Analyze produce";
  announce(
    user ? "Choose a photo to scan." : "Sign in to claim your first free scan.",
  );
}
$("#clear").onclick = resetImage;
$("#choose").onclick = () => file.click();
$("#take").onclick = () => camera.click();
drop.onclick = () => file.click();
drop.onkeydown = (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    file.click();
  }
};
for (const e of ["dragenter", "dragover"])
  drop.addEventListener(e, (x) => {
    x.preventDefault();
    drop.classList.add("drag");
  });
for (const e of ["dragleave", "drop"])
  drop.addEventListener(e, (x) => {
    x.preventDefault();
    drop.classList.remove("drag");
  });
drop.addEventListener("drop", (e) => provide(e.dataTransfer.files[0]));
file.onchange = () => provide(file.files[0]);
camera.onchange = () => provide(camera.files[0]);
async function provide(f) {
  if (!f || busy) return;
  resetImage();
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(f.type) ||
    f.size > 12 * 1024 * 1024
  ) {
    announce("Please choose a JPEG, PNG or WebP image under 12 MB.", true);
    return;
  }
  try {
    const bitmap = await createImageBitmap(f);
    const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(bitmap.width * scale));
    cv.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(bitmap, 0, 0, cv.width, cv.height);
    bitmap.close();
    image = cv.toDataURL("image/jpeg", 0.85);
    preview.src = image;
    preview.hidden = false;
    $("#upload-placeholder").hidden = true;
    $("#clear").hidden = false;
    scanBtn.disabled = false;
    announce(
      user
        ? "Photo ready. Choose when you’ll eat it, then scan."
        : "Photo ready. You’ll need a verified account to scan.",
    );
    scanBtn.textContent = user ? "Analyze produce" : "Continue to sign in";
  } catch {
    announce("This image could not be opened. Try another photo.", true);
  }
}
const picks = [
  {
    label: "Center tomato",
    title: "Best pick",
    short: "Even red color · Smooth skin",
    quality: "Top pick",
    reason:
      "The skin looks evenly red and intact. Check for soft spots before choosing it.",
    box: [23, 21, 51, 53],
  },
  {
    label: "Upper left tomato",
    title: "Second pick",
    short: "Deep red · Ribbed surface",
    quality: "Check folds",
    reason:
      "Look in the folds near the stem for cracks that may be hidden in the photo.",
    box: [7, 3, 28, 17],
  },
  {
    label: "Right tomato",
    title: "Third pick",
    short: "Partly hidden · Check the back",
    quality: "Partial view",
    reason:
      "Only part of this tomato is visible. Turn it over to check the other side.",
    box: [76, 30, 24, 31],
  },
];
let activePick = 0;
function selectPick(i) {
  activePick = i;
  $$(".pin").forEach((p, j) => p.setAttribute("aria-pressed", String(i === j)));
  $("#pick-name").textContent = picks[i].title;
  $("#pick-description").textContent = picks[i].short;
}
$$(".pin").forEach((p, i) => (p.onclick = () => selectPick(i)));
$(".next-pick").onclick = () => selectPick((activePick + 1) % picks.length);
$(".preview-report").onclick = () => {
  if (
    $("#result-badge").textContent === "EXAMPLE" &&
    !$("#real-results").hidden
  ) {
    $("#results").scrollIntoView();
    return;
  }
  sample();
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $(".navlinks").classList.contains("open")) {
    $(".menu-btn").click();
    $(".menu-btn").focus();
  }
});
const sampleData = {
  produce: "Tomatoes",
  summary:
    "Example for today. Of the three marked tomatoes, the center one has the most even color and the clearest view of its skin.",
  picks,
  concerns: "Look closely for mold, cracks, leakage or severe bruising.",
  checks:
    "Gently inspect the skin and smell near the stem. Avoid fruit with visible spoilage.",
  storage:
    "Keep unripe tomatoes at room temperature; use ripe tomatoes promptly.",
  recipe: "Tomato and herb salad; roasted tomato toast.",
};
function renderResult(data, src, sampleMode = false) {
  $("#example").hidden = true;
  const root = $("#real-results");
  root.hidden = false;
  root.replaceChildren();
  $("#result-badge").textContent = sampleMode ? "EXAMPLE" : "VISUAL ESTIMATE";
  const photo = el("div", "result-photo");
  const im = el("img");
  im.src = src;
  im.alt = sampleMode
    ? "Concept preview"
    : "Submitted produce with approximate candidate markers";
  photo.append(im);
  for (const [i, p] of data.picks.entries()) {
    if (!Array.isArray(p.box) || p.box.length !== 4) continue;
    const [x, y, w, h] = p.box;
    if (
      [x, y, w, h].some((n) => typeof n !== "number" || !Number.isFinite(n)) ||
      w <= 0 ||
      h <= 0
    )
      continue;
    const mark = el("div", "marker");
    mark.style.left = x + "%";
    mark.style.top = y + "%";
    mark.style.width = w + "%";
    mark.style.height = h + "%";
    mark.append(el("b", "", String(i + 1)));
    photo.append(mark);
  }
  root.append(
    photo,
    el("h3", "result-title", data.produce || "Produce report"),
    el(
      "p",
      "result-summary",
      (data.count ? data.count + " visible items (estimated) · " : "") +
        (data.summary || ""),
    ),
  );
  for (const [i, p] of data.picks.entries()) {
    const row = el("div", "pick-row");
    const content = el("div");
    content.append(el("strong", "", p.label), el("p", "", p.reason));
    row.append(
      el("div", "rank", String(i + 1)),
      content,
      el("span", "quality", p.quality),
    );
    root.append(row);
  }
  for (const [label, key] of [
    ["Visible concerns", "concerns"],
    ["In-person checks", "checks"],
    ["Storage guidance", "storage"],
    ["Recipe ideas", "recipe"],
  ]) {
    if (!data[key]) continue;
    const card = el("div", "guidance");
    card.append(el("h4", "", label), el("p", "", data[key]));
    root.append(card);
  }
  root.append(
    button(
      sampleMode ? "Back to scanner" : "Start another scan",
      "secondary full",
      () => {
        if (!sampleMode) resetImage();
        $("#example").hidden = false;
        root.hidden = true;
        $("#result-badge").textContent = "EXAMPLE";
        $("#scan").scrollIntoView();
      },
    ),
  );
}
function sample() {
  if (busy) return;
  if ($("#result-badge").textContent === "VISUAL ESTIMATE") {
    const current = $("#real-results");
    const saved = Array.from(current.childNodes);
    renderResult(sampleData, "/media/tomatoes.webp", true);
    const back = current.lastElementChild;
    back.textContent = "Return to your report";
    back.replaceWith(
      button(back.textContent, "secondary full", () => {
        current.replaceChildren(...saved);
        $("#result-badge").textContent = "VISUAL ESTIMATE";
        $("#results").scrollIntoView({ block: "start" });
      }),
    );
  } else renderResult(sampleData, "/media/tomatoes.webp", true);
  $("#results").tabIndex = -1;
  $("#results").focus({ preventScroll: true });
  $("#results").scrollIntoView({ block: "start" });
}
$("#sample-btn").onclick = sample;
scanBtn.onclick = async () => {
  if (!image || busy) return;
  if (!config.live) {
    announce(
      "Live AI is not activated. No fake result has been generated; view the labeled sample report to explore the experience.",
      true,
    );
    return;
  }
  if (!user) {
    authDialog(false);
    return;
  }
  if (user.credits < 1) {
    announce("Choose a scan pack to continue.", true);
    $("#plans").scrollIntoView();
    return;
  }
  busy = true;
  $(".scanner-panel").inert = true;
  scanBtn.disabled = true;
  scanBtn.textContent = "Analyzing visible details…";
  announce("Sending your photo for visual analysis…");
  try {
    const r = await api("scan", { image, mode, days: Number(days.value) });
    renderResult(r.report, image);
    await refresh();
    $("#results").scrollIntoView({ block: "start", behavior: "smooth" });
  } catch (e) {
    announce(e.message, true);
  } finally {
    busy = false;
    $(".scanner-panel").inert = false;
    scanBtn.disabled = !image;
    scanBtn.textContent = "Analyze produce";
  }
};
$$(".buy").forEach(
  (b) =>
    (b.onclick = () => {
      const attempt = crypto.randomUUID();
      const r = showDialog(
        "Choose your payment method",
        "One-time purchase. Credits are added after confirmed payment.",
      );
      for (const [key, label] of [
        ["stripe", "Card / Stripe"],
        ["paypal", "PayPal"],
      ]) {
        const enabled = Boolean(config.paymentMethods?.[key]);
        const option = button(
          label + (enabled ? "" : " · Coming soon"),
          "secondary full",
          async () => {
            if (!user) {
              authDialog(true);
              return;
            }
            option.disabled = true;
            try {
              const result = await api(
                key === "stripe" ? "checkout" : "paypal-create",
                { pack: b.dataset.pack, attempt },
              );
              location.assign(result.url);
            } catch (e) {
              const root = showDialog("Checkout unavailable", e.message);
              root.append(button("Close", "secondary full", close));
            } finally {
              option.disabled = false;
            }
          },
        );
        option.disabled = !enabled;
        r.append(option);
      }
      r.append(button("Close", "secondary full", close));
    }),
);
const v = $("#concept-video"),
  sound = $("#sound-toggle");
if (v && sound) {
  function soundState() {
    sound.textContent = v.muted ? "Enable sound" : "Mute sound";
    sound.setAttribute("aria-pressed", String(!v.muted));
  }
  sound.onclick = () => {
    v.muted = !v.muted;
    if (!v.muted && v.paused) v.play().catch(() => {});
    soundState();
  };
  v.addEventListener("volumechange", soundState);
  soundState();
}
const paymentQuery = new URLSearchParams(location.search);
if (paymentQuery.get("paypal") === "return" && paymentQuery.get("token")) {
  const root = showDialog(
    "Confirming your payment",
    "Please wait while PayPal confirms the payment.",
  );
  api("paypal-capture", { orderId: paymentQuery.get("token") })
    .then(() => {
      showDialog("Payment confirmed", "Your scan credits are ready.").append(
        button("Done", "primary full", close),
      );
      refresh();
    })
    .catch((e) => {
      root.append(
        el("p", "status-line error", e.message),
        button("Close", "secondary full", close),
      );
    });
  history.replaceState({}, "", location.pathname + location.hash);
} else if (paymentQuery.get("paypal") === "cancel") {
  history.replaceState({}, "", location.pathname + location.hash);
}

$$("[data-info]").forEach(
  (b) =>
    (b.onclick = () => {
      const content =
        b.dataset.info === "privacy"
          ? [
              "Privacy overview",
              "Your uploaded photo is processed to generate visual estimates; this app does not intentionally persist photo files. When enabled, the AI provider receives your image, the account provider processes account information, and Stripe or PayPal hosts checkout. Avoid including identifiable people or personal details in photos. Contact the project owner via SamerTall.com about privacy questions.",
            ]
          : [
              "Use terms",
              "This is an independent prototype for general produce-shopping guidance. Visual assessments are approximate, not measurements or assurances of food safety. Use your own judgment. Paid scan packs are not available until the billing integration is activated.",
            ];
      const r = showDialog(...content);
      r.append(button("Close", "secondary full", close));
    }),
);
if (new URLSearchParams(location.search).get("checkout") === "success") {
  showDialog(
    "Payment submitted",
    "Credits will appear after Stripe confirms payment. You can close this message and refresh your account.",
  );
  history.replaceState({}, "", location.pathname + location.hash);
}
