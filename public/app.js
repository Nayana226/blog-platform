const state = {
  user: JSON.parse(localStorage.getItem("inkwell_user") || "null"),
  token: localStorage.getItem("inkwell_token"),
  posts: [],
  currentPost: null,
};
const app = document.querySelector("#app");
const modalWrap = document.querySelector("#modalWrap");
const modalContent = document.querySelector("#modalContent");
const toast = document.querySelector("#toast");
const api = async (url, options = {}) => {
  const response = await fetch("/api" + url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = response.status === 204 ? {} : await response.json();
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
};
const escapeHtml = (value) =>
  String(value || "").replace(
    /[&<>'"]/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "'": "&#039;",
        '"': "&quot;",
      })[char],
  );
const formatDate = (date) =>
  new Date(date).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const showToast = (message) => {
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2800);
};
const navigate = (hash) => {
  location.hash = hash;
};

function renderHome() {
  app.innerHTML = `<section class="hero"><div><p class="eyebrow">A publication by curious people</p><h1>Ideas that make<br>you <em>pause.</em></h1></div><p class="hero-note">Inkwell is a quiet corner for useful thoughts, considered opinions, and the occasional beautiful tangent.</p></section><section class="content-band"><div class="section-head"><h2>Fresh from the press</h2><div class="filters"><input class="field" id="searchInput" type="search" placeholder="Search stories" aria-label="Search stories"><select class="select" id="categoryFilter" aria-label="Filter by category"><option value="">All categories</option><option>Ideas</option><option>Design</option><option>Culture</option><option>Work</option></select></div></div><div class="post-grid" id="postGrid"><div class="empty">Loading stories...</div></div></section>`;
  document.querySelector("#searchInput").addEventListener("input", loadPosts);
  document.querySelector("#categoryFilter").addEventListener("change", loadPosts);
  loadPosts();
}
async function loadPosts() {
  try {
    const params = new URLSearchParams();
    const search = document.querySelector("#searchInput")?.value.trim();
    const category = document.querySelector("#categoryFilter")?.value;
    if (search) params.set("search", search);
    if (category) params.set("category", category);
    const data = await api(`/posts${params.toString() ? `?${params}` : ""}`);
    state.posts = data.posts;
    const grid = document.querySelector("#postGrid");
    grid.innerHTML = state.posts.length
      ? state.posts
          .map(
            (post) =>
              `<article class="post-card" data-id="${post.id}"><span class="post-category">${escapeHtml(post.category)}</span><h3>${escapeHtml(post.title)}</h3><p>${escapeHtml(post.excerpt)}</p><div class="card-meta"><span class="author">${escapeHtml(post.author.name)}</span><span>${formatDate(post.created_at)} &middot; ${post.comment_count} comments</span></div></article>`,
          )
          .join("")
      : '<div class="empty">No stories yet. Start the first one.</div>';
    document
      .querySelectorAll(".post-card")
      .forEach((card) =>
        card.addEventListener("click", () =>
          navigate(`post/${card.dataset.id}`),
        ),
      );
  } catch (error) {
    showToast(error.message);
  }
}
function renderDashboard() {
  if (!state.user) return openAuth("login");
  app.innerHTML = '<section class="dashboard"><div class="empty">Loading your dashboard...</div></section>';
  loadDashboard();
}
async function loadDashboard() {
  try {
    const data = await api("/dashboard");
    const postWord = data.posts.length === 1 ? "story" : "stories";
    app.innerHTML = `<section class="dashboard"><div class="dashboard-head"><div><p class="eyebrow">Your inkwell</p><h1>${escapeHtml(data.user.name)}</h1><p class="hero-note">${escapeHtml(data.user.email)}</p></div><button class="button button-light" id="logoutButton">Log out</button></div><div class="dashboard-stats"><strong>${data.posts.length}</strong><span>${postWord} published</span></div><div class="section-head"><h2>Your stories</h2><button class="button button-dark" id="dashboardWrite">Write a story <span>+</span></button></div><div class="post-grid">${data.posts.length ? data.posts.map(post => `<article class="post-card" data-id="${post.id}"><span class="post-category">${escapeHtml(post.category)}</span><h3>${escapeHtml(post.title)}</h3><p>${escapeHtml(post.excerpt)}</p><div class="card-meta"><span>${formatDate(post.created_at)}</span><span>${post.comment_count} comments</span></div></article>`).join("") : '<div class="empty">You have not published a story yet.</div>'}</div></section>`;
    document.querySelector("#logoutButton").onclick = logout;
    document.querySelector("#dashboardWrite").onclick = () => renderEditor();
    document.querySelectorAll(".post-card").forEach(card => card.onclick = () => navigate(`post/${card.dataset.id}`));
  } catch (error) { showToast(error.message); }
}
function renderDetail(id) {
  app.innerHTML =
    '<div class="detail"><a class="back" href="#home">&larr; All stories</a><div class="empty">Loading story...</div></div>';
  loadDetail(id);
}
async function loadDetail(id) {
  try {
    const data = await api(`/posts/${id}`);
    state.currentPost = data;
    const { post, comments } = data;
    const controls =
      state.user && state.user.id === post.author.id
        ? `<div class="editor-actions"><button class="button button-light" id="editPost">Edit story</button><button class="button button-light" id="deletePost">Delete</button></div>`
        : "";
    app.innerHTML = `<article class="detail"><a class="back" href="#home">&larr; All stories</a><span class="post-category">${escapeHtml(post.category)}</span><h1>${escapeHtml(post.title)}</h1><p class="detail-lead">${escapeHtml(post.excerpt)}</p><div class="detail-meta"><span class="author">By ${escapeHtml(post.author.name)}</span><span>${formatDate(post.created_at)}</span></div>${controls}<div class="detail-body">${escapeHtml(post.content)}</div><section class="comments"><h2>${comments.length} thoughtful ${comments.length === 1 ? "response" : "responses"}</h2>${comments.map((comment) => `<div class="comment"><div class="comment-head"><span class="author">${escapeHtml(comment.author.name)}</span><span>${formatDate(comment.created_at)}</span></div><p class="comment-body">${escapeHtml(comment.body)}</p></div>`).join("") || '<p class="hero-note">Be the first to add a perspective.</p>'}<form class="comment-form" id="commentForm"><input class="field" name="body" placeholder="Add to the conversation..." required><button class="button button-dark">Comment</button></form></section></article>`;
    document
      .querySelector("#commentForm")
      .addEventListener("submit", submitComment);
    if (document.querySelector("#editPost"))
      document.querySelector("#editPost").onclick = () => renderEditor(post);
    if (document.querySelector("#deletePost"))
      document.querySelector("#deletePost").onclick = deletePost;
  } catch (error) {
    showToast(error.message);
  }
}
async function submitComment(event) {
  event.preventDefault();
  if (!state.user) return openAuth("login");
  try {
    const body = new FormData(event.target).get("body");
    await api(`/posts/${state.currentPost.post.id}/comments`, {
      method: "POST",
      body: JSON.stringify({ body }),
    });
    showToast("Comment published.");
    renderDetail(state.currentPost.post.id);
  } catch (error) {
    showToast(error.message);
  }
}
async function deletePost() {
  if (!confirm("Delete this story?")) return;
  try {
    await api(`/posts/${state.currentPost.post.id}`, { method: "DELETE" });
    showToast("Story deleted.");
    navigate("home");
  } catch (error) {
    showToast(error.message);
  }
}
function renderEditor(post = {}) {
  if (!state.user) return openAuth("login");
  app.innerHTML = `<section class="editor"><a class="back" href="#home">&larr; Cancel</a><h1>${post.id ? "Edit your story" : "Write a story"}</h1><form class="form-grid" id="postForm"><label>Title<input class="field" name="title" value="${escapeHtml(post.title)}" placeholder="A title with a little pull" required></label><label>Short introduction<input class="field" name="excerpt" value="${escapeHtml(post.excerpt)}" placeholder="What should readers know before they begin?" required></label><label>Category<select class="select" name="category"><option ${post.category === "Ideas" ? "selected" : ""}>Ideas</option><option ${post.category === "Design" ? "selected" : ""}>Design</option><option ${post.category === "Culture" ? "selected" : ""}>Culture</option><option ${post.category === "Work" ? "selected" : ""}>Work</option></select></label><label>Story<textarea class="textarea" name="content" placeholder="Write something worth sharing..." required>${escapeHtml(post.content)}</textarea></label><div class="editor-actions"><button class="button button-dark">${post.id ? "Save changes" : "Publish story"} <span>+</span></button></div></form></section>`;
  document
    .querySelector("#postForm")
    .addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = Object.fromEntries(new FormData(event.target));
      try {
        const result = await api(post.id ? `/posts/${post.id}` : "/posts", {
          method: post.id ? "PUT" : "POST",
          body: JSON.stringify(form),
        });
        showToast(post.id ? "Changes saved." : "Story published.");
        navigate(`post/${result.post.id}`);
      } catch (error) {
        showToast(error.message);
      }
    });
}
function openAuth(mode = "login") {
  modalWrap.hidden = false;
  const login = mode === "login";
  modalContent.innerHTML = `<h2>${login ? "Welcome back." : "Join the inkwell."}</h2><p>${login ? "Pick up where you left off." : "Create an account and add your voice to the conversation."}</p><form class="form-grid" id="authForm">${login ? "" : '<input class="field" name="name" placeholder="Your name" required>'}<input class="field" type="email" name="email" placeholder="Email address" required><input class="field" type="password" name="password" placeholder="Password" minlength="6" required><button class="button button-dark">${login ? "Log in" : "Create account"}</button></form><p class="switch-auth">${login ? "New here?" : "Already a member?"} <button class="text-button" id="switchAuth">${login ? "Create an account" : "Log in"}</button></p>`;
  document.querySelector("#authForm").addEventListener("submit", submitAuth);
  document.querySelector("#switchAuth").onclick = () =>
    openAuth(login ? "register" : "login");
}
async function submitAuth(event) {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(event.target));
  try {
    const data = await api(`/auth/${form.name ? "register" : "login"}`, {
      method: "POST",
      body: JSON.stringify(form),
    });
    state.user = data.user;
    state.token = data.token;
    localStorage.setItem("inkwell_user", JSON.stringify(state.user));
    localStorage.setItem("inkwell_token", state.token);
    modalWrap.hidden = true;
    updateAccount();
    showToast(`Good to see you, ${state.user.name.split(" ")[0]}.`);
  } catch (error) {
    showToast(error.message);
  }
}
function updateAccount() {
  const button = document.querySelector("#accountButton");
  button.textContent = state.user
    ? state.user.name.charAt(0).toUpperCase()
    : "?";
  button.title = state.user ? `${state.user.name} - log out` : "Log in";
}
function logout() {
  state.user = null;
  state.token = null;
  localStorage.clear();
  updateAccount();
  showToast("You are logged out.");
  navigate("home");
}
function route() {
  const parts = location.hash.slice(1).split("/");
  if (parts[0] === "post" && parts[1]) renderDetail(parts[1]);
  else if (parts[0] === "write") renderEditor();
  else if (parts[0] === "dashboard") renderDashboard();
  else renderHome();
}
document.querySelector(".write-button").onclick = () => renderEditor();
document.querySelector("#accountButton").onclick = () => {
  if (state.user) navigate("dashboard");
  else openAuth("login");
};
document
  .querySelectorAll("[data-close]")
  .forEach((element) => (element.onclick = () => (modalWrap.hidden = true)));
window.addEventListener("hashchange", route);
updateAccount();
route();
