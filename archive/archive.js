const PROJECT_JSON_URL = "../assets/json/project.json";
let archiveProjects = [];
let archiveProjectData = null;
let imageCycleTimer = null;
let selectedArchiveProjectId = null;
const desktopPreview = window.matchMedia("(min-width: 1201px)");

document.addEventListener("DOMContentLoaded", async () => {
  const menu = document.querySelector(".listMenu");

  function showCategory(savedId) {
    const filters = [...menu.querySelectorAll("a")];
    const hash = location.hash.replaceAll(encodeURIComponent("워크샵"), encodeURIComponent("워크숍"));
    const tag = filters.find(link => link.hash === hash)?.textContent || "전체";
    for (const link of filters) {
      const active = link.textContent === tag;
      link.parentElement.classList.toggle("selected", active);
      if (active) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
    if (!archiveProjectData) return;

    const projects = tag === "전체" ? archiveProjects
      : archiveProjects.filter(project => FlowerSite.projectTags(project.output).includes(tag));
    renderArchive(projects);
    const first = projects.find(project => savedId && project.id === savedId) || projects[0];
    if (desktopPreview.matches && first) {
      selectProject(first.id);
    } else {
      clearImageCycle();
      selectedArchiveProjectId = null;
      delete document.querySelector(".archiveProjectList").dataset.selectedProjectId;
      const preview = document.querySelector(".projectPreview");
      delete preview.dataset.initialized;
      preview.textContent = projects.length ? "" : "이 카테고리에 등록된 프로젝트가 없습니다.";
    }
  }

  menu.addEventListener("click", event => {
    const link = event.target.closest("a");
    if (!link) return;
    event.preventDefault();
    history.replaceState(null, "", link.hash);
    showCategory();
  });
  showCategory();
  try {
    const projectData = await (window.FlowerContent ? FlowerContent.fetchProjects() : FlowerSite.fetchJSON(PROJECT_JSON_URL));
    FlowerSite.saveData("projects", projectData);
    FlowerSite.appendProjectTags(projectData, "");
    archiveProjectData = projectData;
    archiveProjects = flattenProjects(projectData);
    showCategory(FlowerSite.readPageState()?.selectedProjectId);
    desktopPreview.addEventListener("change", () => showCategory());
    window.addEventListener("hashchange", () => showCategory());
    FlowerSite.restorePageState();
  } catch (error) {
    console.error("모아보기 데이터를 불러오는 중 오류 발생:", error);
    renderArchiveError("프로젝트 데이터를 불러오지 못했습니다.");
  }
});

function getProjectEndDate(project) {
  const duration = project?.duration || "";
  const matches = [...duration.matchAll(/(\d{4})\.(\d{1,2})\.(\d{1,2})\./g)];

  if (!matches.length) {
    return 0;
  }

  const lastMatch = matches[matches.length - 1];
  const year = Number(lastMatch[1]);
  const month = Number(lastMatch[2]);
  const day = Number(lastMatch[3]);

  return new Date(year, month - 1, day).getTime();
}

function flattenProjects(projectData) {
  return Object.entries(projectData)
    .filter(([, projects]) => Array.isArray(projects))
    .flatMap(([key, projects]) => {
      const groupNumber = key.match(/\d+/)?.[0] || key;

      return projects
        .slice()
        .reverse()
        .map((project) => ({
          ...project,
          generationLabel: `${groupNumber}기`,
        }));
    })
    .sort((a, b) => {
      const endDateDiff = getProjectEndDate(b) - getProjectEndDate(a);

      if (endDateDiff !== 0) {
        return endDateDiff;
      }

      return (a.name || "").localeCompare(b.name || "", "ko");
    });
}

function renderArchive(projects) {
  const list = document.querySelector(".archiveProjectList");

  if (!list) return;

  list.innerHTML = "";

  const header = document.createElement("li");
  header.className = "archiveListHeader";
  header.innerHTML = `
    <span>제목</span>
    <span>형태</span>
  `;
  list.appendChild(header);

  projects.forEach((project) => {
    list.appendChild(createProjectListItem(project));
  });
}

function ensurePreviewShell() {
  const preview = document.querySelector(".projectPreview");
  if (!preview || preview.dataset.initialized === "true") return;

  preview.innerHTML = `
    <div class="projectPreviewHeader">
      <h2 id="projectPreviewTitle">제목 없음</h2>
    </div>

    <div class="projectPreviewBody">
      <p id="projectPreviewDescription"></p>
      <div class="projectPreviewMeta">
        <p id="projectPreviewDuration"></p>
      </div>
    </div>

    <div class="projectPreviewGallery">
      <div id="projectPreviewTrack" class="projectPreviewTrack"></div>
    </div>
  `;

  preview.dataset.initialized = "true";
}

function createProjectListItem(project) {
  const item = document.createElement("li");
  item.className = "archiveProjectItem";

  const button = document.createElement("a");
  button.href = `./project-detail.html?id=${encodeURIComponent(project.id)}`;
  button.className = "archiveProjectButton";
  button.dataset.projectId = project.id;
  button.innerHTML = `
    <span class="archiveProjectName">${FlowerSite.escapeHtml(project.name || "제목 없음")}</span>
    <span class="archiveProjectMeta">${FlowerSite.escapeHtml(FlowerSite.projectTags(project.output).join(", ") || project.duration || "프로젝트")}</span>
  `;

  button.addEventListener("pointerenter", () => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    selectProject(project.id);
  });

  button.addEventListener("focus", () => selectProject(project.id));
  button.addEventListener("click", () => {
    FlowerSite.saveData("project-handoff", { projectId: project.id, data: archiveProjectData });
    document.querySelector(".archiveProjectList").dataset.selectedProjectId = project.id;
    FlowerSite.savePageState({ selectedProjectId: project.id });
  });

  item.appendChild(button);
  return item;
}

function selectProject(projectId) {
  if (!desktopPreview.matches || !projectId) return;

  const project = archiveProjects.find((item) => item.id === projectId);
  if (!project) return;

  document.querySelector(".archiveProjectList").dataset.selectedProjectId = projectId;

  document.querySelectorAll(".archiveProjectButton").forEach((button) => {
    button.classList.toggle("is-selected", button.dataset.projectId === projectId);
  });

  if (selectedArchiveProjectId === projectId) return;
  selectedArchiveProjectId = projectId;
  updateProjectPreview(project);
}

function updateProjectPreview(project) {
  ensurePreviewShell();

  const title = document.getElementById("projectPreviewTitle");
  const description = document.getElementById("projectPreviewDescription");
  const duration = document.getElementById("projectPreviewDuration");
  const track = document.getElementById("projectPreviewTrack");

  if (title) title.textContent = project.name || "제목 없음";
  if (description) FlowerSite.renderProjectDescription(description, project.description, project.website_url);
  if (duration) duration.textContent = project.duration || "";

  const images = getProjectImageSequence(project);
  const gallery = track?.closest(".projectPreviewGallery");
  if (track) {
    if (images.length > 0) {
      startImageCycle(images, track, gallery);
    } else {
      track.innerHTML = "";
      clearImageCycle();
    }
  }

}

function isUsableImageValue(value) {
  if (typeof value !== "string") return false;

  const trimmedValue = value.trim();
  if (!trimmedValue) return false;
  if (trimmedValue === "이미지 링크" || trimmedValue === "undefined" || trimmedValue === "null") {
    return false;
  }

  return true;
}

function startImageCycle(images, trackElement, galleryElement = trackElement.parentElement) {
  clearImageCycle();

  const validImages = (images || []).filter(isUsableImageValue);
  if (!validImages.length || !trackElement) return;

  trackElement.innerHTML = "";

  validImages.forEach((imageUrl, index) => {
    const slide = document.createElement("div");
    slide.className = "projectPreviewSlide";
    slide.classList.add("is-image-loading");

    const img = document.createElement("img");
    img.src = buildImageUrl(imageUrl, "w1200");
    img.alt = "프로젝트 이미지";
    img.loading = index < 2 ? "eager" : "lazy";
    img.decoding = "async";
    FlowerSite.setImageLoadingState(img, slide);

    slide.appendChild(img);
    trackElement.appendChild(slide);
  });

  const beginCycle = () => {
    const firstSlide = trackElement.querySelector(".projectPreviewSlide");
    if (!firstSlide) return;

    const computedStyle = window.getComputedStyle(trackElement);
    const gap = Number.parseFloat(computedStyle.gap || "24") || 24;
    const slideWidth = firstSlide.getBoundingClientRect().width;
    const step = slideWidth + gap;
    const viewportWidth = galleryElement ? galleryElement.clientWidth : trackElement.clientWidth;
    const maxTranslate = Math.max(trackElement.scrollWidth - viewportWidth, 0);

    trackElement.style.transition = "transform 0.9s ease";
    trackElement.style.willChange = "transform";
    trackElement.style.transform = "translate3d(0, 0, 0)";

    if (maxTranslate <= 0) {
      return;
    }

    let currentTranslate = 0;
    imageCycleTimer = FlowerSite.createAutoCycle(galleryElement, () => {
      const width = galleryElement.clientWidth;
      const maxTranslate = Math.max(trackElement.scrollWidth - width, 0);
      currentTranslate = currentTranslate + step >= maxTranslate - 1 ? 0 : currentTranslate + step;
      trackElement.style.transform = `translate3d(-${currentTranslate}px, 0, 0)`;
    }, [], 2600);
  };

  imageCycleTimer = { destroy: FlowerSite.onImagesReady(
    [...trackElement.querySelectorAll("img")].slice(0, 2), beginCycle) };

}

function clearImageCycle() {
  imageCycleTimer?.destroy();
  imageCycleTimer = null;
}

function getProjectImageSequence(project) {
  const images = [];

  (project.works || []).forEach((work) => {
    normalizeImages(work).forEach((imageUrl) => {
      if (isUsableImageValue(imageUrl)) {
        images.push(imageUrl);
      }
    });
  });

  if (images.length > 0) return [...new Set(images)];
  if (isUsableImageValue(project.image)) return [project.image];
  return [];
}

function normalizeImages(work) {
  if (!work) return [];

  if (Array.isArray(work.images) && work.images.length > 0) {
    return work.images.filter(isUsableImageValue);
  }

  if (isUsableImageValue(work.image)) {
    return [work.image];
  }

  return [];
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

function renderArchiveError(message) {
  const list = document.querySelector(".archiveProjectList");
  const preview = document.querySelector(".projectPreview");

  if (list) {
    list.innerHTML = `
      <li class="archiveListHeader"><span>제목</span><span>형태</span></li>
      <li class="archiveProjectItem"><button type="button" class="archiveProjectButton is-selected" disabled>${message}</button></li>
    `;
  }

  if (preview) {
    preview.innerHTML = `<p class="archiveErrorText">${message}</p>`;
  }
}
