/* ==========================================================================
   CineArchive — Application Logic
   Pure vanilla JS: rendering, filtering, sorting, stats, watch-time & themes
   ========================================================================== */

(() => {
  "use strict";

  const FALLBACK_POSTER = "assets/default-poster.png";
  const PERSONAL_RATINGS_KEY = "cinearchive_personal_ratings_v1";

  const GENRE_THEME_MAP = {
    horror: { theme: "horror", label: "Horror • Crimson" },
    thriller: { theme: "thriller", label: "Thriller • Midnight" },
    "sci-fi": { theme: "sci-fi", label: "Sci-Fi • Cyber Navy" },
    romance: { theme: "romance", label: "Romance • Burgundy" },
    comedy: { theme: "comedy", label: "Comedy • Warm Amber" },
    fantasy: { theme: "fantasy", label: "Fantasy • Emerald" },
    action: { theme: "action", label: "Action • Obsidian Red" },
    animation: { theme: "animation", label: "Animation • Prism" },
    mystery: { theme: "mystery", label: "Mystery • Amethyst" },
    drama: { theme: "drama", label: "Drama • Bronze" },
  };

  const state = {
    search: "",
    type: "all",
    genres: new Set(),
    year: "",
    director: "",
    actor: "",
    minRating: "",
    language: "",
    sort: "recent-added",
    showDuplicates: true,
    personalRatings: loadPersonalRatings(),
  };

  // DOM References
  const els = {
    posterGrid: document.getElementById("poster-grid"),
    emptyState: document.getElementById("empty-state"),
    resultsCount: document.getElementById("results-count"),
    searchInput: document.getElementById("search-input"),
    sortSelect: document.getElementById("sort-select"),
    filterToggle: document.getElementById("filter-toggle"),
    filterPanel: document.getElementById("filter-panel"),
    filterCount: document.getElementById("filter-count"),
    genrePills: document.getElementById("genre-pills"),
    filterYear: document.getElementById("filter-year"),
    filterDirector: document.getElementById("filter-director"),
    filterActor: document.getElementById("filter-actor"),
    filterRating: document.getElementById("filter-rating"),
    filterLanguage: document.getElementById("filter-language"),
    resetBtn: document.getElementById("reset-filters-btn"),
    emptyResetBtn: document.getElementById("empty-reset-btn"),
    toggleDuplicates: document.getElementById("toggle-show-duplicates"),
    dialog: document.getElementById("detail-dialog"),
    dialogCloseBtn: document.getElementById("dialog-close-btn"),
    detailContent: document.getElementById("detail-content"),
    themeLabel: document.getElementById("active-theme-label"),
    // Stats
    statTotalTitles: document.getElementById("stat-total-titles"),
    statDuplicatesNote: document.getElementById("stat-duplicates-note"),
    statMovies: document.getElementById("stat-movies"),
    statSeries: document.getElementById("stat-series"),
    statSeriesSub: document.getElementById("stat-series-sub"),
    statAnime: document.getElementById("stat-anime"),
    statWatchHours: document.getElementById("stat-watch-hours"),
    statWatchDays: document.getElementById("stat-watch-days"),
    statAvgRating: document.getElementById("stat-avg-rating"),
    statRatedCount: document.getElementById("stat-rated-count"),
  };

  let cardRevealObserver = null;

  function loadPersonalRatings() {
    try {
      const raw = localStorage.getItem(PERSONAL_RATINGS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function savePersonalRating(id, val) {
    if (val) {
      state.personalRatings[id] = Number(val);
    } else {
      delete state.personalRatings[id];
    }
    try {
      localStorage.setItem(PERSONAL_RATINGS_KEY, JSON.stringify(state.personalRatings));
    } catch {
      // Ignore storage quota errors
    }
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatMinutes(totalMin) {
    if (!totalMin || totalMin <= 0) return "Not available";
    const hrs = Math.floor(totalMin / 60);
    const mins = totalMin % 60;
    if (hrs === 0) return `${mins} min`;
    return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
  }

  function formatDaysHours(totalMin) {
    const totalHours = Math.floor(totalMin / 60);
    const days = Math.floor(totalHours / 24);
    const remHours = totalHours % 24;
    return `${days}d ${remHours}h`;
  }

  function getItemDurationMinutes(item) {
    if (item.type === "movie") {
      if (item.isDuplicate) return 0;
      const sessions = typeof item.viewingSessions === "number" ? item.viewingSessions : 1;
      return item.runtime ? item.runtime * sessions : 0;
    }
    if (typeof item.confirmedWatchedMinutes === "number" && item.confirmedWatchedMinutes > 0) {
      return item.confirmedWatchedMinutes;
    }
    if (Array.isArray(item.seasons) && item.seasons.length > 0) {
      let mins = 0;
      for (const season of item.seasons) {
        for (const ep of season.episodes || []) {
          if (ep.watched && ep.runtime) mins += ep.runtime;
        }
      }
      if (mins > 0) return mins;
    }
    return 0;
  }

  function getItemEstimatedMinutes(item) {
    if (item.type === "movie") return getItemDurationMinutes(item);
    if (typeof item.estimatedTotalMinutes === "number" && item.estimatedTotalMinutes > 0) {
      return item.estimatedTotalMinutes;
    }
    return getItemDurationMinutes(item);
  }

  // =========================================================================
  // Overview Statistics Calculation
  // =========================================================================
  function computeAndRenderStats(data) {
    const uniqueItems = data.filter((item) => !item.isDuplicate);
    const duplicateCount = data.length - uniqueItems.length;

    const movies = uniqueItems.filter((i) => i.type === "movie");
    const series = uniqueItems.filter((i) => i.type === "series");
    const anime = uniqueItems.filter((i) => i.type === "anime");

    let totalSeasons = 0;
    let confirmedEpisodes = 0;
    let confirmedMinutes = 0;
    let estimatedMinutes = 0;

    for (const item of uniqueItems) {
      if (item.type === "movie") {
        const m = getItemDurationMinutes(item);
        confirmedMinutes += m;
        estimatedMinutes += m;
      } else {
        if (typeof item.totalSeasons === "number") totalSeasons += item.totalSeasons;
        else if (Array.isArray(item.seasons)) totalSeasons += item.seasons.length;

        if (typeof item.confirmedWatchedMinutes === "number" && item.confirmedWatchedMinutes > 0) {
          confirmedMinutes += item.confirmedWatchedMinutes;
          if (typeof item.totalEpisodes === "number") confirmedEpisodes += item.totalEpisodes;
        } else if (Array.isArray(item.seasons)) {
          for (const s of item.seasons) {
            for (const ep of s.episodes || []) {
              if (ep.watched) {
                confirmedEpisodes += 1;
                if (ep.runtime) confirmedMinutes += ep.runtime;
              }
            }
          }
        }
        estimatedMinutes += getItemEstimatedMinutes(item);
      }
    }

    const ratedItems = uniqueItems.filter((i) => typeof i.imdbRating === "number" && i.imdbRating > 0);
    const avgRating =
      ratedItems.length > 0
        ? (ratedItems.reduce((sum, i) => sum + i.imdbRating, 0) / ratedItems.length).toFixed(2)
        : "N/A";

    const confirmedHours = Math.round(confirmedMinutes / 60);
    const estimatedHours = Math.round(estimatedMinutes / 60);

    els.statTotalTitles.textContent = uniqueItems.length.toLocaleString();
    els.statDuplicatesNote.textContent =
      duplicateCount > 0 ? `+${duplicateCount} duplicate entries flagged` : "Unique titles";
    els.statMovies.textContent = movies.length.toLocaleString();
    els.statSeries.textContent = series.length.toLocaleString();
    els.statSeriesSub.textContent = `${totalSeasons.toLocaleString()} seasons · ${confirmedEpisodes.toLocaleString()} episodes`;
    els.statAnime.textContent = anime.length.toLocaleString();
    els.statWatchHours.textContent = `${confirmedHours.toLocaleString()} hrs`;
    els.statWatchDays.textContent =
      estimatedHours > confirmedHours
        ? `${formatDaysHours(confirmedMinutes)} confirmed (${estimatedHours.toLocaleString()}h est. full)`
        : `${formatDaysHours(confirmedMinutes)} total watch time`;
    els.statAvgRating.textContent = avgRating;
    els.statRatedCount.textContent = `Across ${ratedItems.length} rated titles`;
  }

  // =========================================================================
  // Populate Filter Facets Dynamically
  // =========================================================================
  function populateFacets(data) {
    const genreCounts = new Map();
    const years = new Set();
    const directors = new Set();
    const actors = new Set();
    const languages = new Set();

    for (const item of data) {
      for (const g of item.genres || []) {
        if (g && g !== "Not available") {
          genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
        }
      }
      if (item.year) years.add(item.year);
      if (item.director && item.director !== "Not available") {
        item.director.split(",").forEach((d) => {
          const clean = d.trim();
          if (clean) directors.add(clean);
        });
      }
      for (const c of item.cast || []) {
        if (c && c !== "Not available" && c !== "Various") actors.add(c.trim());
      }
      if (item.language && item.language !== "Not available") {
        item.language.split(",").forEach((l) => {
          const clean = l.trim();
          if (clean) languages.add(clean);
        });
      }
    }

    // Top genres sorted by frequency
    const sortedGenres = [...genreCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([g]) => g);

    els.genrePills.innerHTML = sortedGenres
      .map(
        (g) =>
          `<button type="button" class="genre-pill" data-genre="${escapeHtml(g)}">${escapeHtml(
            g
          )} <span aria-hidden="true">(${genreCounts.get(g)})</span></button>`
      )
      .join("");

    // Years
    [...years]
      .sort((a, b) => b - a)
      .forEach((y) => {
        const opt = document.createElement("option");
        opt.value = String(y);
        opt.textContent = String(y);
        els.filterYear.appendChild(opt);
      });

    // Directors
    [...directors]
      .sort((a, b) => a.localeCompare(b))
      .forEach((d) => {
        const opt = document.createElement("option");
        opt.value = d;
        opt.textContent = d;
        els.filterDirector.appendChild(opt);
      });

    // Actors
    [...actors]
      .sort((a, b) => a.localeCompare(b))
      .forEach((a) => {
        const opt = document.createElement("option");
        opt.value = a;
        opt.textContent = a;
        els.filterActor.appendChild(opt);
      });

    // Languages
    [...languages]
      .sort((a, b) => a.localeCompare(b))
      .forEach((l) => {
        const opt = document.createElement("option");
        opt.value = l;
        opt.textContent = l;
        els.filterLanguage.appendChild(opt);
      });
  }

  // =========================================================================
  // Dynamic Genre-Based Atmosphere
  // =========================================================================
  function applyGenreTheme(genresList) {
    if (!genresList || genresList.length === 0) {
      document.body.setAttribute("data-genre-theme", "default");
      els.themeLabel.textContent = "Cinematic Dark";
      return;
    }

    for (const g of genresList) {
      const key = g.toLowerCase();
      if (GENRE_THEME_MAP[key]) {
        document.body.setAttribute("data-genre-theme", GENRE_THEME_MAP[key].theme);
        els.themeLabel.textContent = GENRE_THEME_MAP[key].label;
        return;
      }
    }

    document.body.setAttribute("data-genre-theme", "default");
    els.themeLabel.textContent = "Cinematic Dark";
  }

  function syncThemeFromFilters() {
    if (state.genres.size > 0) {
      applyGenreTheme([...state.genres]);
    } else {
      applyGenreTheme([]);
    }
  }

  // =========================================================================
  // Filtering & Sorting
  // =========================================================================
  function getFilteredAndSorted() {
    const q = state.search.trim().toLowerCase();

    const filtered = movieLibrary.filter((item) => {
      if (!state.showDuplicates && item.isDuplicate) return false;
      if (state.type !== "all" && item.type !== state.type) return false;

      if (state.genres.size > 0) {
        const itemGenres = new Set((item.genres || []).map((g) => g.toLowerCase()));
        for (const selected of state.genres) {
          if (!itemGenres.has(selected.toLowerCase())) return false;
        }
      }

      if (state.year && String(item.year) !== state.year) return false;

      if (state.director) {
        const dir = (item.director || "").toLowerCase();
        if (!dir.includes(state.director.toLowerCase())) return false;
      }

      if (state.actor) {
        const hasActor = (item.cast || []).some(
          (c) => c.toLowerCase() === state.actor.toLowerCase()
        );
        if (!hasActor) return false;
      }

      if (state.minRating) {
        if (typeof item.imdbRating !== "number" || item.imdbRating < Number(state.minRating)) {
          return false;
        }
      }

      if (state.language) {
        const lang = (item.language || "").toLowerCase();
        if (!lang.includes(state.language.toLowerCase())) return false;
      }

      if (q) {
        const hay = [
          item.title,
          item.director,
          item.franchise || "",
          ...(item.cast || []),
          ...(item.genres || []),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      switch (state.sort) {
        case "recent-added":
          return (b.dateAdded || "").localeCompare(a.dateAdded || "");
        case "recent-watched":
          return (b.watchedDate || b.dateAdded || "").localeCompare(
            a.watchedDate || a.dateAdded || ""
          );
        case "year-desc":
          return (b.year || 0) - (a.year || 0);
        case "year-asc":
          return (a.year || 9999) - (b.year || 9999);
        case "rating-desc": {
          const ra = typeof a.imdbRating === "number" ? a.imdbRating : -1;
          const rb = typeof b.imdbRating === "number" ? b.imdbRating : -1;
          return rb - ra;
        }
        case "rating-asc": {
          const ra = typeof a.imdbRating === "number" ? a.imdbRating : 99;
          const rb = typeof b.imdbRating === "number" ? b.imdbRating : 99;
          return ra - rb;
        }
        case "alpha-asc":
          return a.title.localeCompare(b.title);
        case "runtime-desc":
          return getItemEstimatedMinutes(b) - getItemEstimatedMinutes(a);
        default:
          return 0;
      }
    });

    return sorted;
  }

  function hasActiveFilters() {
    return (
      state.search !== "" ||
      state.type !== "all" ||
      state.genres.size > 0 ||
      state.year !== "" ||
      state.director !== "" ||
      state.actor !== "" ||
      state.minRating !== "" ||
      state.language !== "" ||
      !state.showDuplicates
    );
  }

  function syncFilterControl() {
    const activeCount =
      state.genres.size +
      Number(Boolean(state.year)) +
      Number(Boolean(state.director)) +
      Number(Boolean(state.actor)) +
      Number(Boolean(state.minRating)) +
      Number(Boolean(state.language)) +
      Number(!state.showDuplicates);

    els.filterCount.textContent = String(activeCount);
    els.filterCount.hidden = activeCount === 0;
    els.filterToggle.classList.toggle("is-active", activeCount > 0);
    els.filterToggle.setAttribute("aria-expanded", String(!els.filterPanel.hidden));
  }

  function getCardTheme(item) {
    for (const genre of item.genres || []) {
      const key = String(genre).toLowerCase();
      if (GENRE_THEME_MAP[key]) return GENRE_THEME_MAP[key].theme;
      if (key === "science fiction" || key === "science-fiction") return "sci-fi";
      if (key === "animated" || key === "animation") return "animation";
    }
    if (item.type === "anime") return "animation";
    return "default";
  }

  function revealPosterCards() {
    const cards = els.posterGrid.querySelectorAll(".poster-card");
    if (cardRevealObserver) cardRevealObserver.disconnect();

    if (
      !("IntersectionObserver" in window) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      cards.forEach((card) => card.classList.add("is-visible"));
      return;
    }

    cardRevealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px 80px 0px", threshold: 0.08 });

    cards.forEach((card) => cardRevealObserver.observe(card));
  }

  // =========================================================================
  // Render Poster Grid
  // =========================================================================
  function renderLibrary() {
    const items = getFilteredAndSorted();
    els.resetBtn.hidden = !hasActiveFilters();
    els.resultsCount.textContent = `Showing ${items.length} of ${movieLibrary.length} entries`;
    syncFilterControl();

    if (items.length === 0) {
      els.posterGrid.innerHTML = "";
      els.emptyState.hidden = false;
      return;
    }

    els.emptyState.hidden = true;
    const html = items
      .map((item, idx) => {
        const typeLabel =
          item.type === "movie" ? "Movie" : item.type === "series" ? "Series" : "Anime";
        const typeClass =
          item.type === "anime"
            ? "badge-type--anime"
            : item.type === "series"
            ? "badge-type--series"
            : "";
        const ratingText = typeof item.imdbRating === "number" ? `★ ${item.imdbRating.toFixed(1)}` : "IMDb N/A";
        const dupBadge = item.isDuplicate
          ? `<span class="badge-duplicate">Duplicate</span>`
          : "";
        const genresText = (item.genres || []).slice(0, 2).join(" · ");
        const runtimeStr =
          item.type === "movie"
            ? item.runtime
              ? `${item.runtime} min`
              : "Runtime N/A"
            : item.totalSeasons
            ? `${item.totalSeasons} Season${item.totalSeasons > 1 ? "s" : ""}`
            : "Series";
        const loadingAttr = idx < 12 ? "eager" : "lazy";
        const cardTheme = getCardTheme(item);

        return `
          <article class="poster-card" tabindex="0" role="button" data-id="${escapeHtml(
            item.id
          )}" data-card-theme="${cardTheme}" style="--reveal-delay: ${Math.min(idx % 16, 15) * 32}ms" aria-label="${escapeHtml(item.title)} (${item.year || "Year N/A"})">
            <div class="poster-frame">
              <img
                class="poster-img"
                src="${escapeHtml(item.poster || FALLBACK_POSTER)}"
                alt="${escapeHtml(item.title)} poster"
                loading="${loadingAttr}"
                width="300"
                height="450"
                onerror="this.onerror=null;this.src='${FALLBACK_POSTER}';"
              >
              ${dupBadge}
              <div class="poster-overlay" aria-hidden="true">
                <h2 class="overlay-title">${escapeHtml(item.title)}</h2>
                <p class="overlay-summary">
                  <span class="overlay-type ${typeClass}">${typeLabel}</span>
                  <span class="overlay-year">${item.year || "Year N/A"}</span>
                  <span class="overlay-rating">${ratingText}</span>
                </p>
                <div class="overlay-more">
                  <p class="overlay-director">${escapeHtml(item.director || "Not available")}</p>
                  <p class="overlay-runtime">${escapeHtml(runtimeStr)}${genresText ? ` · ${escapeHtml(genresText)}` : ""}</p>
                  <span class="overlay-cta">View details <span aria-hidden="true">↗</span></span>
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    els.posterGrid.innerHTML = html;
    revealPosterCards();
  }

  // =========================================================================
  // Detailed Title Modal
  // =========================================================================
  function openTitleModal(id) {
    const item = movieLibrary.find((x) => x.id === id);
    if (!item) return;

    // Shift atmosphere to match this title's primary genre
    applyGenreTheme(item.genres || []);

    const typeLabel =
      item.type === "movie" ? "Movie" : item.type === "series" ? "TV Series" : "Anime";
    const yearDisplay =
      item.endYear && item.endYear !== item.year ? `${item.year}–${item.endYear}` : item.year || "Not available";
    const imdbDisplay =
      typeof item.imdbRating === "number" ? `★ ${item.imdbRating.toFixed(1)} / 10` : "Not available";
    const personalVal = state.personalRatings[item.id] ?? item.personalRating ?? "";

    const genreChips = (item.genres || [])
      .map((g) => `<span class="detail-chip">${escapeHtml(g)}</span>`)
      .join("");

    const castText =
      Array.isArray(item.cast) && item.cast.length > 0 ? item.cast.join(", ") : "Not available";

    let metaGridHtml = "";
    if (item.type === "movie") {
      metaGridHtml = `
        <div class="meta-item"><span class="meta-label">Director</span><span class="meta-value">${escapeHtml(item.director)}</span></div>
        <div class="meta-item"><span class="meta-label">Main Cast</span><span class="meta-value">${escapeHtml(castText)}</span></div>
        <div class="meta-item"><span class="meta-label">Runtime</span><span class="meta-value">${formatMinutes(item.runtime)}</span></div>
        <div class="meta-item"><span class="meta-label">Language</span><span class="meta-value">${escapeHtml(item.language)}</span></div>
        <div class="meta-item"><span class="meta-label">Country</span><span class="meta-value">${escapeHtml(item.country)}</span></div>
        <div class="meta-item"><span class="meta-label">Release Date</span><span class="meta-value">${escapeHtml(item.releaseDate || String(item.year || "Not available"))}</span></div>
        <div class="meta-item"><span class="meta-label">Date Added</span><span class="meta-value">${escapeHtml(item.dateAdded || "Not available")}</span></div>
        <div class="meta-item"><span class="meta-label">Date Watched</span><span class="meta-value">${escapeHtml(item.watchedDate || "Not available")}</span></div>
        ${item.franchise ? `<div class="meta-item"><span class="meta-label">Franchise</span><span class="meta-value">${escapeHtml(item.franchise)}</span></div>` : ""}
      `;
    } else {
      const confirmedMin = getItemDurationMinutes(item);
      const estMin = getItemEstimatedMinutes(item);
      const totalRuntimeStr =
        confirmedMin > 0
          ? formatMinutes(confirmedMin)
          : estMin > 0
          ? `~${formatMinutes(estMin)} (est.)`
          : "Not available";

      metaGridHtml = `
        <div class="meta-item"><span class="meta-label">Creator / Director</span><span class="meta-value">${escapeHtml(item.director)}</span></div>
        <div class="meta-item"><span class="meta-label">Main Cast</span><span class="meta-value">${escapeHtml(castText)}</span></div>
        <div class="meta-item"><span class="meta-label">Total Seasons</span><span class="meta-value">${item.totalSeasons ?? "Not available"}</span></div>
        <div class="meta-item"><span class="meta-label">Total Episodes</span><span class="meta-value">${item.totalEpisodes ?? "Not available"}</span></div>
        <div class="meta-item"><span class="meta-label">Total Watch Time</span><span class="meta-value">${escapeHtml(totalRuntimeStr)}</span></div>
        <div class="meta-item"><span class="meta-label">Language</span><span class="meta-value">${escapeHtml(item.language)}</span></div>
        <div class="meta-item"><span class="meta-label">Country</span><span class="meta-value">${escapeHtml(item.country)}</span></div>
        <div class="meta-item"><span class="meta-label">Date Added</span><span class="meta-value">${escapeHtml(item.dateAdded || "Not available")}</span></div>
        <div class="meta-item"><span class="meta-label">Date Completed</span><span class="meta-value">${escapeHtml(item.watchedDate || "Not available")}</span></div>
      `;
    }

    let seasonsHtml = "";
    if (item.type !== "movie") {
      const confirmedMin = getItemDurationMinutes(item);
      const watchPill =
        confirmedMin > 0
          ? `Confirmed Watch Time: ${formatMinutes(confirmedMin)}`
          : "Watch Time: Not verified";

      if (Array.isArray(item.seasons) && item.seasons.length > 0) {
        const accordions = item.seasons
          .map((season, sIdx) => {
            const epRows = (season.episodes || [])
              .map((ep) => {
                const rt = ep.runtime ? `${ep.runtime} min` : "Runtime N/A";
                const rat =
                  typeof ep.imdbRating === "number"
                    ? `IMDb ${ep.imdbRating.toFixed(1)}`
                    : "IMDb N/A";
                return `
                  <li class="episode-row">
                    <span class="episode-name">Episode ${ep.episodeNumber ?? "?"} — ${escapeHtml(
                  ep.name || "Not available"
                )}</span>
                    <span class="episode-meta">${rt} | ${rat}</span>
                  </li>
                `;
              })
              .join("");

            return `
              <details class="season-details" ${sIdx === 0 ? "open" : ""}>
                <summary class="season-summary">
                  <span>Season ${season.seasonNumber}</span>
                  <span class="season-ep-count">${season.episodeCount} episode${
              season.episodeCount === 1 ? "" : "s"
            }</span>
                </summary>
                <ul class="episode-list">${epRows}</ul>
              </details>
            `;
          })
          .join("");

        seasonsHtml = `
          <section class="seasons-section" aria-label="Seasons and episodes">
            <div class="seasons-header">
              <h2 class="seasons-title">Seasons &amp; Episodes</h2>
              <span class="watchtime-pill">${escapeHtml(watchPill)}</span>
            </div>
            <div class="season-accordion">${accordions}</div>
          </section>
        `;
      } else {
        seasonsHtml = `
          <section class="seasons-section" aria-label="Seasons and episodes">
            <div class="seasons-header">
              <h2 class="seasons-title">Seasons &amp; Episodes</h2>
              <span class="watchtime-pill">${escapeHtml(watchPill)}</span>
            </div>
            <div class="unverified-notice">
              Episode-level details have not been verified for this title.
            </div>
          </section>
        `;
      }
    }

    const noteBanner =
      item.duplicateNote || item.note
        ? `<div class="detail-chip">${escapeHtml(item.duplicateNote || item.note)}</div>`
        : "";

    els.detailContent.innerHTML = `
      <div class="detail-hero">
        <div class="detail-poster-wrap">
          <img
            src="${escapeHtml(item.poster || FALLBACK_POSTER)}"
            alt="${escapeHtml(item.title)} poster"
            onerror="this.onerror=null;this.src='${FALLBACK_POSTER}';"
          >
        </div>
        <div class="detail-info">
          <div class="detail-kicker">
            <span>${typeLabel}</span>
            <span>&bull;</span>
            <span>${escapeHtml(String(yearDisplay))}</span>
            ${item.imdbId && item.imdbId !== "Not available" ? `<span>&bull; ${escapeHtml(item.imdbId)}</span>` : ""}
          </div>
          <h1 id="detail-title" class="detail-title">${escapeHtml(item.title)}</h1>
          <div class="detail-badges">
            <span class="detail-chip detail-chip--imdb">IMDb ${escapeHtml(imdbDisplay)}</span>
            ${genreChips}
            ${noteBanner}
          </div>
          <div class="detail-meta-grid">${metaGridHtml}</div>
          <div class="personal-rating-row">
            <label for="personal-rating-input" class="meta-label">Your Personal Rating:</label>
            <select id="personal-rating-input" class="personal-rating-select" data-item-id="${escapeHtml(item.id)}">
              <option value="">Not rated</option>
              ${[10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
                .map(
                  (n) =>
                    `<option value="${n}" ${Number(personalVal) === n ? "selected" : ""}>${n} / 10</option>`
                )
                .join("")}
            </select>
          </div>
        </div>
      </div>
      ${seasonsHtml}
    `;

    const ratingSelect = document.getElementById("personal-rating-input");
    if (ratingSelect) {
      ratingSelect.addEventListener("change", (e) => {
        savePersonalRating(item.id, e.target.value);
      });
    }

    els.dialog.showModal();
  }

  // =========================================================================
  // Event Listeners
  // =========================================================================
  function bindEvents() {
    els.searchInput.addEventListener("input", (e) => {
      state.search = e.target.value;
      renderLibrary();
    });

    els.filterToggle.addEventListener("click", () => {
      els.filterPanel.hidden = !els.filterPanel.hidden;
      syncFilterControl();
    });

    document.addEventListener("pointerdown", (e) => {
      if (!els.filterPanel.hidden && !e.target.closest(".controls-section")) {
        els.filterPanel.hidden = true;
        syncFilterControl();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !els.filterPanel.hidden) {
        els.filterPanel.hidden = true;
        syncFilterControl();
        els.filterToggle.focus();
      }
    });

    document.querySelectorAll(".type-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".type-pill").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        state.type = btn.dataset.type;
        renderLibrary();
      });
    });

    els.genrePills.addEventListener("click", (e) => {
      const btn = e.target.closest(".genre-pill");
      if (!btn) return;
      const genre = btn.dataset.genre;
      if (state.genres.has(genre)) {
        state.genres.delete(genre);
        btn.classList.remove("is-active");
      } else {
        state.genres.add(genre);
        btn.classList.add("is-active");
      }
      syncThemeFromFilters();
      renderLibrary();
    });

    els.filterYear.addEventListener("change", (e) => {
      state.year = e.target.value;
      renderLibrary();
    });

    els.filterDirector.addEventListener("change", (e) => {
      state.director = e.target.value;
      renderLibrary();
    });

    els.filterActor.addEventListener("change", (e) => {
      state.actor = e.target.value;
      renderLibrary();
    });

    els.filterRating.addEventListener("change", (e) => {
      state.minRating = e.target.value;
      renderLibrary();
    });

    els.filterLanguage.addEventListener("change", (e) => {
      state.language = e.target.value;
      renderLibrary();
    });

    els.sortSelect.addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderLibrary();
    });

    els.toggleDuplicates.addEventListener("change", (e) => {
      state.showDuplicates = e.target.checked;
      renderLibrary();
    });

    const resetAll = () => {
      state.search = "";
      state.type = "all";
      state.genres.clear();
      state.year = "";
      state.director = "";
      state.actor = "";
      state.minRating = "";
      state.language = "";
      state.showDuplicates = true;
      els.searchInput.value = "";
      els.filterYear.value = "";
      els.filterDirector.value = "";
      els.filterActor.value = "";
      els.filterRating.value = "";
      els.filterLanguage.value = "";
      els.toggleDuplicates.checked = true;
      document.querySelectorAll(".type-pill").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.type === "all");
      });
      document.querySelectorAll(".genre-pill").forEach((b) => b.classList.remove("is-active"));
      syncThemeFromFilters();
      renderLibrary();
    };

    els.resetBtn.addEventListener("click", resetAll);
    els.emptyResetBtn.addEventListener("click", resetAll);

    // Card click & keyboard activation
    els.posterGrid.addEventListener("click", (e) => {
      const card = e.target.closest(".poster-card");
      if (card) openTitleModal(card.dataset.id);
    });

    els.posterGrid.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const card = e.target.closest(".poster-card");
        if (card) {
          e.preventDefault();
          openTitleModal(card.dataset.id);
        }
      }
    });

    // Dialog close & light-dismiss fallback for browsers without closedBy
    els.dialogCloseBtn.addEventListener("click", () => els.dialog.close());
    els.dialog.addEventListener("close", () => {
      syncThemeFromFilters();
    });

    if (!("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const outside = (e) => {
        const r = els.dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      els.dialog.addEventListener("pointerdown", (e) => {
        pressedOutside = outside(e);
      });
      els.dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && outside(e)) els.dialog.close();
      });
    }
  }

  // =========================================================================
  // Initialize
  // =========================================================================
  function init() {
    if (typeof movieLibrary === "undefined" || !Array.isArray(movieLibrary)) {
      els.resultsCount.textContent = "Error: movies.js dataset could not be loaded.";
      return;
    }
    computeAndRenderStats(movieLibrary);
    populateFacets(movieLibrary);
    renderLibrary();
    bindEvents();
  }

  init();
})();
