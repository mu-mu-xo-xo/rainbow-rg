const mobile = window.matchMedia("(max-width: 760px)");
const header = document.querySelector(".header");
const menuButton = header.querySelector(".menu-toggle");
const navigation = document.getElementById("navigation");

function updateHeaderHeight() {
  document.documentElement.style.setProperty("--header-height", header.offsetHeight + "px");
}

const menuMotion = window.matchMedia("(prefers-reduced-motion: no-preference)");
let menuAnimation;

function menuFrame() {
  const style = getComputedStyle(navigation);
  return {
    height: navigation.getBoundingClientRect().height + "px",
    paddingTop: style.paddingTop,
    paddingBottom: style.paddingBottom,
    opacity: style.opacity,
  };
}

function setMenu(open, animate = false, afterLayout) {
  menuButton.hidden = !mobile.matches;
  // The icon and navigation share the same expanded state.
  menuButton.setAttribute("aria-expanded", String(open));
  menuButton.setAttribute("aria-label", open ? "メニューを閉じる" : "メニューを開く");
  navigation.inert = mobile.matches && !open;
  const collapsed = { height: "0px", paddingTop: "0px", paddingBottom: "0px", opacity: 0 };
  const start = navigation.hidden ? collapsed : menuFrame();
  menuAnimation?.cancel();
  navigation.style.removeProperty("overflow");

  if (!mobile.matches || !animate || !menuMotion.matches) {
    navigation.hidden = mobile.matches && !open;
    updateHeaderHeight();
    afterLayout?.();
    return;
  }

  navigation.hidden = false;
  const end = open ? menuFrame() : collapsed;
  navigation.style.overflow = "hidden";
  menuAnimation = navigation.animate([start, end], {
    duration: 360,
    easing: "ease-in-out",
  });
  menuAnimation.onfinish = () => {
    navigation.hidden = !open;
    navigation.style.removeProperty("overflow");
    menuAnimation = undefined;
    updateHeaderHeight();
    afterLayout?.();
  };
}

setMenu(false);
new ResizeObserver(updateHeaderHeight).observe(header);
mobile.addEventListener("change", () => setMenu(false));

menuButton.addEventListener("click", () => {
  setMenu(menuButton.getAttribute("aria-expanded") === "false", true);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menuButton.getAttribute("aria-expanded") === "true") {
    setMenu(false, true);
    menuButton.focus();
  }
});

document.addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (!link) return;

  const fromMobileMenu = mobile.matches && navigation.contains(link);
  if (fromMobileMenu) {
    const href = link.getAttribute("href");
    const target = href?.startsWith("#") && document.getElementById(href.slice(1));
    const followAnchor = target && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (followAnchor) event.preventDefault();

    menuButton.focus({ preventScroll: true });
    setMenu(false, true, followAnchor ? () => {
      if (location.hash !== href) history.pushState(null, "", href);
      target.scrollIntoView({ block: "start" });
    } : undefined);
  }
});

const scheduleFilter = document.querySelector(".schedule-filter");
if (scheduleFilter) {
  const buttons = [...scheduleFilter.querySelectorAll("button")];
  const scheduleEntries = document.getElementById("schedule-entries");
  const desktopRows = [...scheduleEntries.rows];
  const mobileRows = [...desktopRows].sort((first, second) =>
    Number(first.dataset.mobileOrder) - Number(second.dataset.mobileOrder)
  );
  let activeCategory = buttons[0].dataset.category;

  function renderSchedule() {
    scheduleFilter.hidden = !mobile.matches;
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.category === activeCategory));
    }
    const rows = mobile.matches ? mobileRows : desktopRows;
    for (const row of rows) {
      row.hidden = mobile.matches && row.dataset.category !== activeCategory;
    }
    scheduleEntries.append(...rows);
  }

  for (const button of buttons) {
    button.addEventListener("click", () => {
      activeCategory = button.dataset.category;
      renderSchedule();
    });
  }

  mobile.addEventListener("change", renderSchedule);
  renderSchedule();
}

const recitalPhotos = document.getElementById("recital-photos");
if (recitalPhotos) {
  const controls = document.querySelector(".recital-controls");
  const previousPhoto = controls.querySelector(".recital-prev");
  const nextPhoto = controls.querySelector(".recital-next");
  const photoCount = controls.querySelector(".recital-count");
  const autoplayButton = controls.querySelector(".recital-autoplay");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const lightbox = document.querySelector(".recital-lightbox");
  const zoomButton = lightbox.querySelector(".lightbox-zoom");
  const enlargedPhoto = zoomButton.querySelector("img");
  zoomButton.addEventListener("click", (event) => {
    const zoomed = zoomButton.getAttribute("aria-pressed") === "true";
    const rect = zoomButton.getBoundingClientRect();
    enlargedPhoto.style.transformOrigin = event.detail
      ? `${event.clientX - rect.left}px ${event.clientY - rect.top}px`
      : "center";
    zoomButton.setAttribute("aria-pressed", String(!zoomed));
  });
  const enlargedCount = lightbox.querySelector(".lightbox-count");
  const slides = [...recitalPhotos.querySelectorAll("img")].map((photo, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "recital-slide";
    button.setAttribute("aria-label", photo.alt + "を拡大");
    button.setAttribute("aria-haspopup", "dialog");
    button.addEventListener("click", () => {
      showEnlargedPhoto(index);
      lightbox.showModal();
      restartAutoplay();
    });
    photo.replaceWith(button);
    button.append(photo);
    return { photo, button };
  });
  // Matching slides at both ends let a swipe continue in either direction.
  function makeLoopSlide(photo) {
    const wrapper = document.createElement("div");
    wrapper.className = "recital-slide";
    wrapper.setAttribute("aria-hidden", "true");
    wrapper.inert = true;
    const image = photo.cloneNode();
    image.alt = "";
    wrapper.append(image);
    return wrapper;
  }

  const beforeFirst = makeLoopSlide(slides[slides.length - 1].photo);
  const afterLast = makeLoopSlide(slides[0].photo);
  let currentPhoto = 0;
  let enlargedIndex = 0;
  let paused = reducedMotion.matches;
  let touching = false;
  let autoplayTimer;
  let settleTimer;
  let animationFrame;
  const slideDuration = 900;

  function showEnlargedPhoto(index) {
    zoomButton.setAttribute("aria-pressed", "false");
    enlargedIndex = (index + slides.length) % slides.length;
    const { photo } = slides[enlargedIndex];
    enlargedPhoto.alt = photo.alt;
    enlargedPhoto.src = photo.src;
    enlargedCount.textContent = `${enlargedIndex + 1} / ${slides.length}`;
  }

  function updatePhotoCount() {
    photoCount.textContent = `${currentPhoto + 1} / ${slides.length}`;
    slides.forEach(({ button }, index) => {
      button.tabIndex = !mobile.matches || index === currentPhoto ? 0 : -1;
    });
  }

  function updateAutoplayButton() {
    autoplayButton.setAttribute("aria-label", paused ? "自動再生" : "一時停止");
    autoplayButton.classList.toggle("is-paused", paused);
    photoCount.setAttribute("aria-live", paused ? "polite" : "off");
  }

  function settleScroll() {
    clearTimeout(settleTimer);
    settleTimer = undefined;
    const width = recitalPhotos.clientWidth;
    if (!mobile.matches || lightbox.open || !width) return;

    const position = Math.round(recitalPhotos.scrollLeft / width);
    const index = ((position - 1) % slides.length + slides.length) % slides.length;
    if (position < 1 || position > slides.length) {
      recitalPhotos.scrollLeft = (index + 1) * width;
    }
    if (index !== currentPhoto) {
      currentPhoto = index;
      updatePhotoCount();
    }
  }

  function finishSlideAnimation() {
    if (animationFrame === undefined) return;
    cancelAnimationFrame(animationFrame);
    animationFrame = undefined;
    recitalPhotos.classList.remove("is-sliding");
    settleScroll();
  }

  function movePhoto(step) {
    finishSlideAnimation();
    settleScroll();
    const target = (currentPhoto + 1 + step) * recitalPhotos.clientWidth;
    if (reducedMotion.matches) {
      recitalPhotos.scrollLeft = target;
      settleScroll();
      return;
    }

    const start = recitalPhotos.scrollLeft;
    const startedAt = performance.now();
    recitalPhotos.classList.add("is-sliding");

    function animateSlide(now) {
      const progress = Math.min(1, (now - startedAt) / slideDuration);
      const eased = progress * progress * (3 - 2 * progress);
      recitalPhotos.scrollLeft = start + (target - start) * eased;
      if (progress < 1) {
        animationFrame = requestAnimationFrame(animateSlide);
      } else {
        finishSlideAnimation();
      }
    }

    animationFrame = requestAnimationFrame(animateSlide);
  }

  function restartAutoplay() {
    clearInterval(autoplayTimer);
    if (!mobile.matches || paused || document.hidden || lightbox.open) return;
    autoplayTimer = setInterval(() => {
      if (!touching && !settleTimer && animationFrame === undefined && !recitalPhotos.querySelector(":focus-visible")) {
        movePhoto(1);
      }
    }, 3000);
  }

  function updateGalleryLayout() {
    finishSlideAnimation();
    controls.hidden = !mobile.matches;
    recitalPhotos.classList.toggle("is-slideshow", mobile.matches);

    if (mobile.matches) {
      recitalPhotos.prepend(beforeFirst);
      recitalPhotos.append(afterLast);
      recitalPhotos.scrollLeft = (currentPhoto + 1) * recitalPhotos.clientWidth;
      updateAutoplayButton();
    } else {
      beforeFirst.remove();
      afterLast.remove();
    }
    updatePhotoCount();
    restartAutoplay();
  }

  previousPhoto.addEventListener("click", () => {
    movePhoto(-1);
    restartAutoplay();
  });
  nextPhoto.addEventListener("click", () => {
    movePhoto(1);
    restartAutoplay();
  });
  autoplayButton.addEventListener("click", () => {
    paused = !paused;
    updateAutoplayButton();
    restartAutoplay();
  });

  recitalPhotos.addEventListener("pointerdown", () => {
    finishSlideAnimation();
    touching = true;
  });
  function endPhotoGesture() {
    if (!touching) return;
    touching = false;
    restartAutoplay();
  }
  window.addEventListener("pointerup", endPhotoGesture);
  window.addEventListener("pointercancel", endPhotoGesture);
  recitalPhotos.addEventListener("scroll", () => {
    if (!mobile.matches || lightbox.open || animationFrame !== undefined) return;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settleScroll, 110);
  }, { passive: true });

  lightbox.querySelector(".lightbox-prev").addEventListener("click", () => showEnlargedPhoto(enlargedIndex - 1));
  lightbox.querySelector(".lightbox-next").addEventListener("click", () => showEnlargedPhoto(enlargedIndex + 1));
  lightbox.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      showEnlargedPhoto(enlargedIndex + (event.key === "ArrowRight" ? 1 : -1));
    }
  });
  lightbox.addEventListener("close", restartAutoplay);
  document.addEventListener("visibilitychange", restartAutoplay);
  mobile.addEventListener("change", updateGalleryLayout);
  updateGalleryLayout();
}

const heroSlideshow = document.querySelector(".hero-slideshow");
if (heroSlideshow) {
  const slides = [...heroSlideshow.querySelectorAll(".hero-image")];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const slideInterval = 4000;
  let current = 0;
  let timer;

  function showNextHeroPhoto() {
    const next = (current + 1) % slides.length;
    if (!slides[next].complete || !slides[next].naturalWidth) return;

    slides[current].classList.remove("is-current");
    slides[current].setAttribute("aria-hidden", "true");
    slides[next].classList.add("is-current");
    slides[next].removeAttribute("aria-hidden");
    current = next;
  }

  function updateHeroPlayback() {
    clearInterval(timer);
    if (!reducedMotion.matches && !document.hidden) {
      timer = setInterval(showNextHeroPhoto, slideInterval);
    }
  }

  reducedMotion.addEventListener("change", updateHeroPlayback);
  document.addEventListener("visibilitychange", updateHeroPlayback);
  updateHeroPlayback();
}

const mascotButtons = document.querySelectorAll(".rainbow-mascot");
const mascotMotion = window.matchMedia("(prefers-reduced-motion: no-preference)");
let mascotClickMotion;
let mascotBubbleTimer;
const mascotMoves = [
  { duration: 740, poses: [{ translate: "0 -30px", scale: "1.08" }, { scale: "1.12 .86" }] },
  { duration: 780, poses: [{ translate: "-26px -6px", rotate: "-16deg" }, { translate: "10px 0", rotate: "8deg" }] },
  { duration: 850, poses: [{ scale: "1.24", translate: "0 -12px" }, { scale: ".94" }] },
  { duration: 820, poses: [{ translate: "28px -18px", rotate: "14deg" }, { translate: "-9px -4px", rotate: "-7deg" }] },
  { duration: 940, poses: [{ translate: "0 -25px", rotate: "-12deg" }, { translate: "0 -4px", scale: "1.14 .88" }, { translate: "0 -14px", rotate: "9deg" }] },
];
mascotButtons.forEach((button, index) => {
  function restoreBubble() {
    button.classList.remove("mascot-bubble-dismissed");
  }

  button.addEventListener("pointerleave", restoreBubble);
  button.addEventListener("blur", restoreBubble);
  button.addEventListener("click", () => {
    clearTimeout(mascotBubbleTimer);
    restoreBubble();
    mascotButtons.forEach((mascot) => {
      mascot.setAttribute("aria-pressed", String(mascot === button));
    });
    mascotBubbleTimer = setTimeout(() => {
      button.setAttribute("aria-pressed", "false");
      button.classList.add("mascot-bubble-dismissed");
    }, 3000);
    if (mascotMotion.matches) {
      const art = button.querySelector(".rainbow-mascot-art");
      mascotClickMotion?.cancel();
      button.classList.add("mascot-has-turned");
      const { duration, poses } = mascotMoves[index];
      const restingPose = { translate: "0 0", rotate: "0deg", scale: "1" };
      mascotClickMotion = art.animate(
        [restingPose, ...poses.map((pose) => ({ ...restingPose, ...pose })), restingPose],
        { duration, easing: "ease-in-out" },
      );
    }
  });
});

const flowMascotButton = document.querySelector(".flow-mascot-button");
if (flowMascotButton) {
  const art = flowMascotButton.querySelector(".rainbow-mascot-art");
  let hop;
  flowMascotButton.addEventListener("click", () => {
    if (mascotMotion.matches) {
      hop?.cancel();
      hop = art.animate(
        [
          { transform: "none" },
          { transform: "translateY(-20px) rotate(-9deg) scale(1.08)", offset: 0.42 },
          { transform: "scale(1.1, .9)", offset: 0.76 },
          { transform: "none" },
        ],
        { duration: 650, easing: "ease-in-out" },
      );
    }
  });
}
