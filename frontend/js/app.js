(function () {
  "use strict";

  var API = "/api";
  var app = document.getElementById("app");
  var nav = document.getElementById("nav");
  var toastEl = document.getElementById("toast");
  document.getElementById("year").textContent = new Date().getFullYear();

  var state = {
    token: localStorage.getItem("ls_token"),
    user: readStoredUser(),
    redirect: null,
    watchId: null,
    map: null,
    markers: {}
  };

  /* ---------------- Helpers ---------------- */

  function readStoredUser() {
    try {
      return JSON.parse(localStorage.getItem("ls_user") || "null");
    } catch (e) {
      return null;
    }
  }

  function setAuth(token, user) {
    state.token = token;
    state.user = user;
    if (token) {
      localStorage.setItem("ls_token", token);
      localStorage.setItem("ls_user", JSON.stringify(user));
    } else {
      localStorage.removeItem("ls_token");
      localStorage.removeItem("ls_user");
      stopSharing(true);
    }
  }

  function esc(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function timeAgo(iso) {
    if (!iso) return "never";
    var diff = (Date.now() - new Date(iso + "Z").getTime()) / 1000;
    if (diff < 60) return "just now";
    if (diff < 3600) return Math.floor(diff / 60) + " min ago";
    if (diff < 86400) return Math.floor(diff / 3600) + " hr ago";
    return Math.floor(diff / 86400) + " day(s) ago";
  }

  var toastTimer = null;
  function toast(message, type) {
    toastEl.textContent = message;
    toastEl.className = "toast show " + (type || "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.className = "toast";
    }, 3200);
  }

  function api(path, options) {
    options = options || {};
    var headers = { "Content-Type": "application/json" };
    if (state.token) headers.Authorization = "Bearer " + state.token;
    return fetch(API + path, {
      method: options.method || "GET",
      headers: headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    }).then(function (res) {
      return res
        .json()
        .catch(function () {
          return {};
        })
        .then(function (data) {
          if (!res.ok) {
            if (res.status === 401 && state.token) {
              setAuth(null, null);
              renderNav();
            }
            throw new Error(data.error || "Request failed (" + res.status + ")");
          }
          return data;
        });
    });
  }

  function go(hash) {
    if (location.hash === hash) {
      router();
    } else {
      location.hash = hash;
    }
  }

  function showError(err) {
    app.innerHTML = '<div class="panel"><div class="error-box">' + esc(err.message) + "</div>" +
      '<a class="btn btn-secondary" href="#/">Back to home</a></div>';
  }

  /* ---------------- Live location sharing ---------------- */

  function startSharing() {
    if (!navigator.geolocation) {
      toast("Your browser does not support location.", "error");
      return;
    }
    if (state.watchId !== null) return;
    state.watchId = navigator.geolocation.watchPosition(
      function (pos) {
        api("/location", {
          method: "POST",
          body: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy
          }
        }).catch(function () {
          /* a transient failure to push a single fix is not shown to the user */
        });
      },
      function () {
        toast("Could not read your location. Check your browser's location permission.", "error");
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 }
    );
  }

  function stopSharing(silent) {
    if (state.watchId !== null) {
      navigator.geolocation.clearWatch(state.watchId);
      state.watchId = null;
    }
    if (!silent) toast("Location sharing stopped.", "success");
  }

  /* ---------------- Navigation ---------------- */

  function renderNav() {
    var hash = location.hash || "#/";
    function cls(h) {
      return hash === h ? ' class="active"' : "";
    }
    var html = '<a href="#/"' + cls("#/") + ">Home</a>";
    if (state.user) {
      html += '<a href="#/invites"' + cls("#/invites") + ">Connections</a>";
      html += '<span class="user-chip">Hi, ' + esc(state.user.name) + "</span>";
      html += '<button id="logoutBtn" type="button">Log out</button>';
    } else {
      html += '<a href="#/login"' + cls("#/login") + ">Log in</a>";
      html += '<a href="#/register"' + cls("#/register") + ">Sign up</a>";
    }
    nav.innerHTML = html;
    var logout = document.getElementById("logoutBtn");
    if (logout) {
      logout.addEventListener("click", function () {
        setAuth(null, null);
        toast("You have been logged out.", "success");
        renderNav();
        go("#/");
      });
    }
  }

  /* ---------------- Home / Dashboard ---------------- */

  function renderHome() {
    if (!state.user) {
      app.innerHTML =
        '<section class="hero">' +
        "<h1>Share your location, only with people you choose</h1>" +
        "<p>Nobody can look you up. A connection only forms once you personally invite someone and they accept it, or you accept their invite. You can stop sharing at any moment.</p>" +
        '<a class="btn" href="#/register">Create a free account</a> ' +
        '<a class="btn btn-outline" style="background:#fff" href="#/login">Log in</a>' +
        "</section>" +
        '<div class="panel"><h3>How it works</h3>' +
        "<ol>" +
        "<li>Create an account and invite someone by their email address.</li>" +
        "<li>They log in or sign up with that same email and accept the invite.</li>" +
        "<li>Once accepted, you can each turn sharing on to appear on the other's map, and turn it off at any time.</li>" +
        "</ol></div>";
      return;
    }

    app.innerHTML =
      '<div class="section-title"><h2>Your map</h2></div>' +
      '<div class="panel">' +
      '<div class="sharing-toggle">' +
      '<label class="switch"><input type="checkbox" id="sharingSwitch"' +
      (state.user.sharing_enabled ? " checked" : "") +
      ' /><span class="slider"></span></label>' +
      '<div><strong id="sharingLabel">' + (state.user.sharing_enabled ? "Sharing is on" : "Sharing is off") + "</strong>" +
      '<div class="muted">When off, nobody can see your location, even people you are connected with.</div></div>' +
      "</div></div>" +
      '<div id="map"></div>' +
      '<div class="section-title"><h3>Connections</h3><a class="btn btn-small btn-outline" href="#/invites">Manage connections</a></div>' +
      '<div id="connList"><p class="muted">Loading...</p></div>';

    initMap();
    var sw = document.getElementById("sharingSwitch");
    sw.addEventListener("change", function () {
      var enabled = sw.checked;
      api("/sharing", { method: "POST", body: { enabled: enabled } })
        .then(function (data) {
          state.user = data.user;
          localStorage.setItem("ls_user", JSON.stringify(state.user));
          document.getElementById("sharingLabel").textContent = enabled ? "Sharing is on" : "Sharing is off";
          if (enabled) {
            startSharing();
            toast("Location sharing is on.", "success");
          } else {
            stopSharing();
          }
          loadConnections();
        })
        .catch(function (err) {
          sw.checked = !enabled;
          toast(err.message, "error");
        });
    });

    if (state.user.sharing_enabled) startSharing();
    loadConnections();
  }

  function initMap() {
    if (state.map) {
      state.map.remove();
      state.map = null;
      state.markers = {};
    }
    state.map = L.map("map").setView([-1.2833, 36.8167], 6); // Kenya-ish default view
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19
    }).addTo(state.map);
  }

  function loadConnections() {
    var list = document.getElementById("connList");
    api("/connections")
      .then(function (data) {
        if (!document.getElementById("connList")) return;
        renderConnectionRows(list, data.connections, true);
        updateMapMarkers(data.connections);
      })
      .catch(function (err) {
        if (list) list.innerHTML = '<div class="error-box">' + esc(err.message) + "</div>";
      });
  }

  function updateMapMarkers(connections) {
    if (!state.map) return;
    var seen = {};
    connections.forEach(function (c) {
      seen[c.connection_id] = true;
      if (!c.location) {
        if (state.markers[c.connection_id]) {
          state.map.removeLayer(state.markers[c.connection_id]);
          delete state.markers[c.connection_id];
        }
        return;
      }
      var latlng = [c.location.lat, c.location.lng];
      if (state.markers[c.connection_id]) {
        state.markers[c.connection_id].setLatLng(latlng);
      } else {
        state.markers[c.connection_id] = L.marker(latlng).addTo(state.map);
      }
      state.markers[c.connection_id].bindPopup(
        "<strong>" + esc(c.user.name) + "</strong><br />Updated " + esc(timeAgo(c.location.updated_at))
      );
    });
    Object.keys(state.markers).forEach(function (id) {
      if (!seen[id]) {
        state.map.removeLayer(state.markers[id]);
        delete state.markers[id];
      }
    });
  }

  function renderConnectionRows(container, connections, withMapNote) {
    if (connections.length === 0) {
      container.innerHTML = '<div class="empty">No connections yet. <a href="#/invites">Invite someone</a>.</div>';
      return;
    }
    container.innerHTML = connections
      .map(function (c) {
        var status = !c.sharing_enabled
          ? '<span class="badge off">Not sharing</span>'
          : c.location
          ? '<span class="badge">Last seen ' + esc(timeAgo(c.location.updated_at)) + "</span>"
          : '<span class="badge off">No location yet</span>';
        return (
          '<div class="list-row">' +
          '<div class="meta"><h4>' + esc(c.user.name) + "</h4>" +
          '<div class="muted">' + esc(c.user.email) + "</div>" +
          "<div>" + status + "</div></div>" +
          '<button class="btn btn-small btn-danger" data-remove="' + esc(c.connection_id) + '">Remove</button>' +
          "</div>"
        );
      })
      .join("");

    var btns = container.querySelectorAll("[data-remove]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", function (e) {
        var id = e.target.getAttribute("data-remove");
        if (!window.confirm("Remove this connection? They will no longer be able to see your location, and you will no longer see theirs.")) return;
        api("/connections/" + encodeURIComponent(id), { method: "DELETE" })
          .then(function () {
            toast("Connection removed.", "success");
            if (document.getElementById("connList")) loadConnections();
            else router();
          })
          .catch(function (err) {
            toast(err.message, "error");
          });
      });
    }
  }

  /* ---------------- Login / Register ---------------- */

  function renderLogin() {
    if (state.user) return go("#/");
    app.innerHTML =
      '<div class="panel form-narrow"><h2>Log in</h2>' +
      '<div id="authError"></div>' +
      '<form id="loginForm">' +
      '<div class="form-row"><label for="lEmail">Email</label><input type="email" id="lEmail" required autocomplete="email" /></div>' +
      '<div class="form-row"><label for="lPassword">Password</label><input type="password" id="lPassword" required autocomplete="current-password" /></div>' +
      '<button class="btn" type="submit" style="width:100%">Log in</button>' +
      "</form>" +
      '<p class="muted" style="margin-top:16px">No account? <a href="#/register">Sign up</a></p></div>';

    document.getElementById("loginForm").addEventListener("submit", function (e) {
      e.preventDefault();
      api("/auth/login", {
        method: "POST",
        body: {
          email: document.getElementById("lEmail").value,
          password: document.getElementById("lPassword").value
        }
      })
        .then(afterAuth)
        .catch(function (err) {
          document.getElementById("authError").innerHTML = '<div class="error-box">' + esc(err.message) + "</div>";
        });
    });
  }

  function renderRegister() {
    if (state.user) return go("#/");
    app.innerHTML =
      '<div class="panel form-narrow"><h2>Create an account</h2>' +
      '<div id="authError"></div>' +
      '<form id="registerForm">' +
      '<div class="form-row"><label for="rName">Full name</label><input type="text" id="rName" required autocomplete="name" /></div>' +
      '<div class="form-row"><label for="rEmail">Email</label><input type="email" id="rEmail" required autocomplete="email" /></div>' +
      '<div class="form-row"><label for="rPassword">Password (min 6 characters)</label><input type="password" id="rPassword" minlength="6" required autocomplete="new-password" /></div>' +
      '<button class="btn" type="submit" style="width:100%">Sign up</button>' +
      "</form>" +
      '<p class="muted" style="margin-top:16px">Already have an account? <a href="#/login">Log in</a></p></div>';

    document.getElementById("registerForm").addEventListener("submit", function (e) {
      e.preventDefault();
      api("/auth/register", {
        method: "POST",
        body: {
          name: document.getElementById("rName").value,
          email: document.getElementById("rEmail").value,
          password: document.getElementById("rPassword").value
        }
      })
        .then(afterAuth)
        .catch(function (err) {
          document.getElementById("authError").innerHTML = '<div class="error-box">' + esc(err.message) + "</div>";
        });
    });
  }

  function afterAuth(data) {
    setAuth(data.token, data.user);
    renderNav();
    toast("Welcome, " + data.user.name + "!", "success");
    var target = state.redirect || "#/";
    state.redirect = null;
    go(target);
  }

  /* ---------------- Invites / Connections management ---------------- */

  function renderInvites() {
    if (!state.token) {
      state.redirect = "#/invites";
      toast("Please log in first.", "error");
      return go("#/login");
    }
    app.innerHTML =
      '<div class="section-title"><h2>Connections</h2></div>' +
      '<div class="panel"><h3>Invite someone</h3>' +
      '<p class="muted">They will only appear on your map once they accept, and only while their own sharing is turned on.</p>' +
      '<div id="inviteError"></div>' +
      '<form id="inviteForm" class="form-row" style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">' +
      '<div style="flex:1;min-width:220px"><label for="iEmail">Their email</label><input type="email" id="iEmail" required /></div>' +
      '<button class="btn" type="submit">Send invite</button>' +
      "</form>" +
      '<div id="inviteResult"></div></div>' +
      '<div class="panel"><h3>Pending invites you sent</h3><div id="sentInvites"><p class="muted">Loading...</p></div></div>' +
      '<div class="panel"><h3>Your connections</h3><div id="connList2"><p class="muted">Loading...</p></div></div>';

    document.getElementById("inviteForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var email = document.getElementById("iEmail").value;
      api("/invites", { method: "POST", body: { email: email } })
        .then(function (data) {
          document.getElementById("inviteError").innerHTML = "";
          var link = location.origin + location.pathname + "#/invite/" + data.invite.token;
          document.getElementById("inviteResult").innerHTML =
            '<div class="info-box">Invite created for ' + esc(email) + ". Send them this link:</div>" +
            "<code class=\"invite-link\">" + esc(link) + "</code>";
          document.getElementById("iEmail").value = "";
          loadSentInvites();
        })
        .catch(function (err) {
          document.getElementById("inviteError").innerHTML = '<div class="error-box">' + esc(err.message) + "</div>";
        });
    });

    loadSentInvites();
    api("/connections")
      .then(function (data) {
        var el = document.getElementById("connList2");
        if (el) renderConnectionRows(el, data.connections, false);
      })
      .catch(function () {});
  }

  function loadSentInvites() {
    api("/invites/sent").then(function (data) {
      var el = document.getElementById("sentInvites");
      if (!el) return;
      var pending = data.invites.filter(function (i) {
        return i.status === "pending";
      });
      if (pending.length === 0) {
        el.innerHTML = '<p class="muted">No pending invites.</p>';
        return;
      }
      el.innerHTML = pending
        .map(function (i) {
          return (
            '<div class="list-row"><div class="meta"><h4>' + esc(i.invitee_email) + "</h4>" +
            '<span class="badge pending">Pending</span></div>' +
            '<button class="btn btn-small btn-outline" data-revoke="' + esc(i.id) + '">Revoke</button></div>'
          );
        })
        .join("");
      var btns = el.querySelectorAll("[data-revoke]");
      for (var i = 0; i < btns.length; i++) {
        btns[i].addEventListener("click", function (e) {
          api("/invites/" + encodeURIComponent(e.target.getAttribute("data-revoke")), { method: "DELETE" })
            .then(function () {
              toast("Invite revoked.", "success");
              loadSentInvites();
            })
            .catch(function (err) {
              toast(err.message, "error");
            });
        });
      }
    });
  }

  function renderInviteAccept(token) {
    app.innerHTML = '<p class="muted">Loading invite...</p>';
    api("/invites/" + encodeURIComponent(token))
      .then(function (data) {
        var invite = data.invite;
        if (invite.status !== "pending") {
          app.innerHTML = '<div class="panel"><div class="info-box">This invite has already been used or was revoked.</div>' +
            '<a class="btn btn-secondary" href="#/">Back to home</a></div>';
          return;
        }
        app.innerHTML =
          '<div class="panel form-narrow"><h2>Connection invite</h2>' +
          "<p><strong>" + esc(invite.owner_name) + "</strong> invited <strong>" + esc(invite.invitee_email) + "</strong> to connect on LocShare.</p>" +
          '<p class="muted">Accepting lets you each see the other\'s location, but only while sharing is switched on. You can remove the connection at any time.</p>' +
          '<div id="acceptArea"></div></div>';

        var area = document.getElementById("acceptArea");
        if (!state.token) {
          area.innerHTML = '<p>Log in or sign up with <strong>' + esc(invite.invitee_email) + "</strong> to accept.</p>" +
            '<a class="btn" href="#/login">Log in</a> <a class="btn btn-outline" href="#/register">Sign up</a>';
          state.redirect = "#/invite/" + token;
          return;
        }
        if (state.user.email !== invite.invitee_email) {
          area.innerHTML = '<div class="error-box">You are logged in as ' + esc(state.user.email) +
            ", but this invite was sent to " + esc(invite.invitee_email) + ". Log out and log in with that email to accept.</div>";
          return;
        }
        area.innerHTML = '<button class="btn" id="acceptBtn">Accept and connect</button>';
        document.getElementById("acceptBtn").addEventListener("click", function () {
          api("/invites/" + encodeURIComponent(token) + "/accept", { method: "POST" })
            .then(function () {
              toast("Connected!", "success");
              go("#/invites");
            })
            .catch(function (err) {
              toast(err.message, "error");
            });
        });
      })
      .catch(showError);
  }

  /* ---------------- Router ---------------- */

  function router() {
    renderNav();
    var hash = location.hash || "#/";
    var path = hash.replace(/^#/, "") || "/";
    window.scrollTo(0, 0);

    var inviteMatch = path.match(/^\/invite\/([^/]+)$/);
    if (path === "/") return renderHome();
    if (path === "/login") return renderLogin();
    if (path === "/register") return renderRegister();
    if (path === "/invites") return renderInvites();
    if (inviteMatch) return renderInviteAccept(inviteMatch[1]);

    app.innerHTML = '<div class="empty"><h2>Page not found</h2><a class="btn btn-secondary" href="#/">Go home</a></div>';
  }

  window.addEventListener("hashchange", router);
  window.addEventListener("beforeunload", function () {
    stopSharing(true);
  });
  router();
})();
