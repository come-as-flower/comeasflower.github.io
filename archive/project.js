let currentProject = null;
let selectedWorkIndex = null;
let selectedImageIndex = 0;
let pendingFocusImage = null;
let slideTimer = null;
let worksCycleTimer = null;
let baseProjectInfo = null;
let lastWorkTrigger = null;

async function initializeProject() {
  const params = new URLSearchParams(window.location.search);
  const projectId = params.get("id");

  if (!projectId) {
    renderError("프로젝트 id가 없습니다.");
    return;
  }

  bindViewerControls();

  try {
    const handoff = FlowerSite.readData("project-handoff", 30000, true);
    let jsonData = handoff?.projectId === projectId ? handoff.data : null;
    if (!jsonData && !window.FlowerContent?.enabled) jsonData = FlowerSite.readData("projects", 300000);
    if (!jsonData) {
      jsonData = await (window.FlowerContent ? FlowerContent.fetchProjects() : FlowerSite.fetchJSON("../assets/json/project.json"));
      FlowerSite.saveData("projects", jsonData);
    }

    const projectResult = findProjectById(jsonData, projectId);

    if (!projectResult) {
      renderError("프로젝트를 찾을 수 없습니다.");
      return;
    }

    const project = projectResult.project;
    document.title = `꽃: 모아보기 - ${project.name || "프로젝트"}`;

    currentProject = project;
    cacheBaseProjectInfo(project);
    renderProjectTagMenu(getAllProjectTags(jsonData));
    renderProject(project);
    FlowerSite.finishDetailLoading();
  } catch (error) {
    console.error("프로젝트 데이터를 불러오는 중 오류 발생:", error);
    renderError("프로젝트 데이터를 불러오지 못했습니다.");
  }
}

// head의 defer 스크립트이므로 DOM이 준비된 상태에서 첫 표시 전에 그립니다.
initializeProject();

function bindViewerControls() {
  const focusViewer = document.getElementById("focusViewer");

  focusViewer?.addEventListener("click", (event) => {
    const navigationButton = event.target.closest(".focusNav");
    if (!navigationButton) return;

    event.stopPropagation();
    if (navigationButton.classList.contains("prev")) {
      showPrevImage();
    } else {
      showNextImage();
    }
  });

  document.addEventListener("click", (event) => {
    if (selectedWorkIndex === null) return;
    if (event.target.closest(".focusViewerSlide, .focusNav, .focusPagination")) return;
    if (event.target.closest(".workThumbButton")) return;
    clearSelectedWork();
  });

  document.addEventListener("keydown", (event) => {
    if (selectedWorkIndex === null) return;

    if (event.key === "Escape") {
      clearSelectedWork();
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      showPrevImage();
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();
      showNextImage();
    }
  });
}

function renderProject(project) {
  restoreProjectInfo();

  const worksList = document.querySelector(".worksList");
  if (!worksList) return;

  worksList.innerHTML = "";

  (project.works || []).forEach((work, index) => {
    const images = normalizeImages(work);
    const thumbSrc = images[0] ? buildImageUrl(images[0], "w900") : "";

    const workDiv = document.createElement("div");
    workDiv.className = "work";
    workDiv.dataset.index = String(index);

    workDiv.innerHTML = `
      <button class="workThumbButton" type="button" aria-label="${escapeHtml(
        work.title || work.creator || "작품"
      )} 보기">
        ${
          thumbSrc
            ? `<img class="workImg border" src="${thumbSrc}" loading="${
                index < 2 ? "eager" : "lazy"
              }" decoding="async" alt="${escapeHtml(
                work.title || work.creator || "작품 이미지"
              )}">`
            : ""
        }
      </button>
    `;

    const thumbButton = workDiv.querySelector(".workThumbButton");
    const thumbnail = thumbButton?.querySelector(".workImg");
    if (thumbnail) {
      thumbButton.classList.add("is-image-loading");
      FlowerSite.setImageLoadingState(thumbnail, thumbButton);
    }

    thumbButton?.addEventListener("click", (event) => {
      if (selectedWorkIndex === index) {
        clearSelectedWork();
      } else {
        selectWork(index, event.detail === 0);
      }
    });

    worksList.appendChild(workDiv);
  });

  clearSelectedWork();
}

function getProjectGroups(projectData) {
  return Object.entries(projectData)
    .filter(([, projects]) => Array.isArray(projects))
    .map(([key, projects]) => {
      const generationId = getGenerationIdFromKey(key);

      return {
        id: generationId,
        label: `${generationId}기`,
        projects,
      };
    })
    .sort((a, b) => Number(b.id) - Number(a.id));
}

function findProjectById(projectData, projectId) {
  for (const [key, projects] of Object.entries(projectData)) {
    if (!Array.isArray(projects)) continue;

    const project = projects.find((item) => item.id === projectId);

    if (project) {
      const generationId = getGenerationIdFromKey(key);

      return {
        project,
        generationId,
      };
    }
  }

  return null;
}

function getGenerationIdFromKey(key) {
  const match = String(key).match(/\d+/);
  return match ? match[0] : String(key);
}

function renderProjectTagMenu(tags) {
  const menu = document.querySelector(".listMenu");
  if (!menu) return;

  menu.innerHTML = "";

  const allTags = ["전체", ...tags];

  allTags.forEach((tag, index) => {
    const item = document.createElement("li");
    item.className = "radioButton";

    if (index === 0) {
      item.classList.add("selected");
    }

    const link = document.createElement("a");
    link.href = tag === "전체" ? "../archive/#all" : `../archive/#${encodeURIComponent(tag)}`;
    link.textContent = tag;

    item.appendChild(link);
    menu.appendChild(item);
  });
}

function getProjectTags(project) {
  return String(project?.output || "")
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function getAllProjectTags(projectData) {
  return [...new Set(
    Object.values(projectData)
      .filter((projects) => Array.isArray(projects))
      .flatMap((projects) => projects.flatMap((project) => getProjectTags(project)))
  )];
}

function selectWork(index, focusViewer = false) {
  if (!currentProject || !currentProject.works?.[index]) return;

  const work = currentProject.works[index];
  const images = normalizeImages(work);

  if (selectedWorkIndex === null) lastWorkTrigger = document.activeElement;
  selectedWorkIndex = index;
  selectedImageIndex = 0;

  stopWorksListCycle();
  document.body.classList.add("work-selected");
  updateSelectedThumbnail(index);
  updateRightPanel(work);
  renderFocusViewer(images);
  if (window.matchMedia("(max-width: 1200px)").matches) {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  if (focusViewer) document.querySelector(".focusNav.next")?.focus({ preventScroll: true });
}

function clearSelectedWork() {
  selectedWorkIndex = null;
  selectedImageIndex = 0;

  document.body.classList.remove("work-selected");
  updateSelectedThumbnail(null);
  restoreProjectInfo();
  stopAutoSlide();

  const viewer = document.getElementById("focusViewer");
  const inner = viewer?.querySelector(".focusViewerInner");
  pendingFocusImage = null;

  if (viewer) {
    viewer.hidden = true;
  }

  if (inner) {
    inner.innerHTML = "";
  }

  const worksList = document.querySelector(".projectWorksList");
  startWorksListCycle(worksList);
  if (lastWorkTrigger?.isConnected) lastWorkTrigger.focus({ preventScroll: true });
  lastWorkTrigger = null;
}

function startWorksListCycle(worksList) {
  stopWorksListCycle();
  if (!worksList || worksList.children.length < 2) return;
  worksCycleTimer = FlowerSite.cycleWorks(worksList,
    [...worksList.querySelectorAll("img")].slice(0, 2));
}

function stopWorksListCycle() {
  worksCycleTimer?.destroy();
  worksCycleTimer = null;
}

function updateSelectedThumbnail(selectedIndex) {
  const works = document.querySelectorAll(".worksList .work");

  works.forEach((workEl, index) => {
    workEl.classList.toggle("is-selected", index === selectedIndex);
  });
}

function updateRightPanel(work) {
  const titleEl = document.querySelector(".flowerNightExplanation h2");
  const textEls = document.querySelectorAll(".flowerNightText p");

  if (titleEl) {
    titleEl.textContent = work.title || work.creator || currentProject?.name || "";
    if (work.title && work.creator) {
      const byline = document.createElement("span");
      byline.className = "workHeadingCreator";
      byline.textContent = `, ${work.creator}`;
      titleEl.append(byline);
    }
  }

  if (textEls[0]) {
    textEls[0].textContent = work.title && work.creator ? work.creator : "";
  }

  if (textEls[1]) {
    textEls[1].innerHTML = FlowerSite.safeRichText(work.description || "");
  }

  if (textEls[2]) {
    textEls[2].replaceChildren();
  }
}

function restoreProjectInfo() {
  if (!baseProjectInfo) return;

  const titleEl = document.querySelector(".flowerNightExplanation h2");
  const textEls = document.querySelectorAll(".flowerNightText p");

  if (titleEl) {
    titleEl.textContent = baseProjectInfo.title;
  }

  if (textEls[0]) {
    FlowerSite.renderProjectDescription(textEls[0], baseProjectInfo.text1, currentProject.website_url);
  }

  if (textEls[1]) {
    textEls[1].textContent = baseProjectInfo.text2;
  }

  if (textEls[2]) {
    textEls[2].replaceChildren();

    baseProjectInfo.creators.forEach((creator, index) => {
      const creatorButton = document.createElement("button");
      creatorButton.type = "button";
      creatorButton.className = "projectCreatorButton";
      creatorButton.textContent = creator;
      creatorButton.addEventListener("click", (event) => {
        event.stopPropagation();
        selectCreatorWork(creator, event.detail === 0);
      });

      textEls[2].appendChild(creatorButton);
      if (index < baseProjectInfo.creators.length - 1) {
        textEls[2].append(" ");
      }
    });
  }
}

function cacheBaseProjectInfo(project) {
  const creators = [...new Set(
    (project.works || [])
      .map((work) => work.creator?.trim())
      .filter(Boolean)
  )];

  baseProjectInfo = {
    title: project.name || "",
    text1: project.description || "",
    text2: project.duration || "",
    creators,
  };
}

function selectCreatorWork(creator, focusViewer = false) {
  const workIndex = (currentProject?.works || []).findIndex(
    (work) => work.creator?.trim() === creator
  );

  if (workIndex >= 0) {
    selectWork(workIndex, focusViewer);
  }
}

function normalizeImages(work) {
  if (Array.isArray(work.images) && work.images.length > 0) {
    return work.images;
  }

  if (work.image) {
    return [work.image];
  }

  return [];
}

function renderFocusViewer(images) {
  stopAutoSlide();
  const viewer = document.getElementById("focusViewer");
  const inner = viewer?.querySelector(".focusViewerInner");

  if (!viewer || !inner) return;

  if (!images.length) {
    viewer.hidden = true;
    inner.innerHTML = "";
    return;
  }

  viewer.hidden = false;
  inner.innerHTML = "";

  const track = document.createElement("div");
  track.className = "focusViewerTrack";

  const slide = document.createElement("div");
  slide.className = "focusViewerSlide is-image-loading";

  const errorMessage = document.createElement("span");
  errorMessage.className = "focusErrorMessage";
  errorMessage.textContent = "이미지를 불러오지 못했습니다.";
  slide.appendChild(errorMessage);
  track.appendChild(slide);
  inner.appendChild(track);
  showFocusImage(slide, images, 0);

  if (images.length === 1) return;

  const previousButton = document.createElement("button");
  previousButton.className = "focusNav prev";
  previousButton.type = "button";
  previousButton.setAttribute("aria-label", "이전 이미지");

  const nextButton = document.createElement("button");
  nextButton.className = "focusNav next";
  nextButton.type = "button";
  nextButton.setAttribute("aria-label", "다음 이미지");

  track.append(previousButton, nextButton);

  const pagination = document.createElement("div");
  pagination.className = "focusPagination";
  pagination.setAttribute("role", "img");
  pagination.setAttribute("aria-label", `전체 ${images.length}장 중 1번째 이미지`);
  images.forEach((_, position) => {
    const dot = document.createElement("span");
    if (position === 0) dot.className = "is-current";
    pagination.appendChild(dot);
  });
  track.appendChild(pagination);
}

async function showFocusImage(slide, images, index) {
  stopAutoSlide();
  const img = new Image();
  pendingFocusImage = img;
  img.className = "focusViewerImg";
  img.alt = currentProject?.works?.[selectedWorkIndex]?.title || "선택한 작품 이미지";
  img.src = buildImageUrl(images[index], "w1600");

  let failed = false;
  try {
    await img.decode();
  } catch {
    failed = true;
  }
  if (pendingFocusImage !== img || !slide.isConnected) return;
  pendingFocusImage = null;

  slide.querySelector(".is-leaving")?.remove();
  const previous = slide.querySelector("img");
  slide.classList.remove("is-image-loading");
  slide.classList.toggle("is-image-error", failed);
  if (!failed) slide.prepend(img);
  if (previous) {
    if (failed || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      previous.remove();
    } else {
      previous.classList.add("is-leaving");
      previous.alt = "";
      const fade = previous.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 320, easing: "ease-in-out", fill: "forwards",
      });
      fade.onfinish = () => previous.remove();
    }
  }

  const pagination = slide.parentElement.querySelector(".focusPagination");
  if (pagination) {
    pagination.setAttribute("aria-label", `전체 ${images.length}장 중 ${index + 1}번째 이미지`);
    [...pagination.children].forEach((dot, position) => dot.classList.toggle("is-current", position === index));
    slideTimer = FlowerSite.createAutoCycle(document.getElementById("focusViewer"), showNextImage,
      [], 4000, undefined, { pauseOnHoverOrFocus: false });
  }
}

function stopAutoSlide() {
  slideTimer?.destroy();
  slideTimer = null;
}

function showPrevImage() {
  changeFocusImage(-1);
}

function showNextImage() {
  changeFocusImage(1);
}

function changeFocusImage(step) {
  const work = currentProject?.works?.[selectedWorkIndex];
  const slide = document.querySelector(".focusViewerSlide");
  if (!work || !slide) return;

  const images = normalizeImages(work);
  if (images.length <= 1) return;

  selectedImageIndex = (selectedImageIndex + step + images.length) % images.length;
  showFocusImage(slide, images, selectedImageIndex);
}

function buildImageUrl(value, size = "w1600") {
  if (!value) return "";

  if (
    value.startsWith("http://") ||
    value.startsWith("https://") ||
    value.startsWith("../../") ||
    value.startsWith("../") ||
    value.startsWith("./") ||
    value.startsWith("/")
  ) {
    return value;
  }

  return `https://drive.google.com/thumbnail?id=${value}&sz=${size}`;
}

function renderError(message) {
  FlowerSite.finishDetailLoading(true);
  const titleEl = document.querySelector(".flowerNightExplanation h2");
  const textEls = document.querySelectorAll(".flowerNightText p");
  const worksList = document.querySelector(".worksList");
  const viewer = document.getElementById("focusViewer");

  if (titleEl) {
    titleEl.textContent = message;
  }

  if (textEls[0]) textEls[0].textContent = "";
  if (textEls[1]) textEls[1].textContent = "";
  if (textEls[2]) textEls[2].textContent = "";

  if (worksList) {
    worksList.innerHTML = "";
  }

  if (viewer) {
    viewer.hidden = true;
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
