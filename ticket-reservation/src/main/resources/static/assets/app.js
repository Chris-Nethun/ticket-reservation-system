(() => {
  const state = {
    token: localStorage.getItem('tickethub.token') || '',
    username: '',
    role: '',
    events: [],
    reservations: [],
    view: 'events',
    authMode: 'login'
  };
  const $ = (selector) => document.querySelector(selector);
  const authView = $('#auth-view');
  const appView = $('#app-view');

  async function api(path, { method = 'GET', body, token = state.token } = {}) {
    const headers = { 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': 'true' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
    if (!response.ok) {
      if (response.status === 401 && token === state.token && state.token && !path.startsWith('/api/auth/')) {
        logout('Your session expired or the token was rejected. Please sign in again.');
      }
      const error = new Error((data && data.message) || (typeof data === 'string' ? data : `HTTP ${response.status}`));
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function showNotice(message, isError = false) {
    const notice = $('#notice');
    notice.textContent = message;
    notice.classList.toggle('error', isError);
    notice.classList.remove('hidden');
    window.clearTimeout(showNotice.timer);
    showNotice.timer = window.setTimeout(() => notice.classList.add('hidden'), 6000);
  }

  function showFormMessage(message) {
    $('#auth-message').textContent = message;
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    const registering = mode === 'register';
    $('#full-name-field').classList.toggle('hidden', !registering);
    $('#auth-title').textContent = registering ? 'Create your account' : 'Welcome back';
    $('#auth-description').textContent = registering ? 'Register as a customer to book tickets.' : 'Sign in to browse and book events.';
    $('#auth-submit').textContent = registering ? 'Create account' : 'Sign in';
    $('#auth-form').elements.password.autocomplete = registering ? 'new-password' : 'current-password';
    $('#auth-form').elements.fullName.required = registering;
    document.querySelectorAll('.auth-tab').forEach(button => button.classList.toggle('active', button.dataset.authMode === mode));
    showFormMessage('');
  }

  function enterApp(user) {
    state.username = user.username;
    state.role = user.role;
    authView.classList.add('hidden');
    appView.classList.remove('hidden');
    const account = $('#account');
    account.classList.remove('hidden');
    account.innerHTML = `<span>${escapeHtml(state.username)}</span><span class="account-role">${escapeHtml(state.role)}</span><button class="small-button" id="logout-button">Sign out</button>`;
    $('#logout-button').addEventListener('click', () => logout());
    $('#admin-tab').classList.toggle('hidden', state.role !== 'ADMIN');
    $('#new-event').classList.toggle('hidden', !['ADMIN', 'ORGANIZER'].includes(state.role));
    selectView(state.view);
    refresh();
  }

  function logout(message = '') {
    localStorage.removeItem('tickethub.token');
    state.token = '';
    state.username = '';
    state.role = '';
    appView.classList.add('hidden');
    authView.classList.remove('hidden');
    $('#account').classList.add('hidden');
    if (message) showFormMessage(message);
  }

  async function refresh() {
    try {
      await loadEvents();
      if (state.view === 'reservations') await loadReservations();
      if (state.view === 'admin' && state.role === 'ADMIN') await loadAdmin();
    } catch (error) {
      showNotice(error.message, true);
    }
  }

  async function loadEvents(keyword = '') {
    const query = keyword.trim() ? `?keyword=${encodeURIComponent(keyword.trim())}` : '';
    state.events = await api(`/api/events${query}`);
    renderEvents();
  }

  function renderEvents() {
    const container = $('#events-list');
    if (!state.events.length) {
      container.innerHTML = '<div class="empty-state">No events match your search.</div>';
      return;
    }
    container.innerHTML = state.events.map(event => {
      const booked = Math.max(0, event.totalSeats - event.availableSeats);
      const percent = event.totalSeats ? Math.min(100, Math.round(booked / event.totalSeats * 100)) : 0;
      const editable = state.role === 'ADMIN' || (state.role === 'ORGANIZER' && event.organizerId === state.username);
      return `<article class="event-card">
        <div class="page-heading"><h3>${escapeHtml(event.name)}</h3><span class="badge">${event.availableSeats} available</span></div>
        <div class="event-meta"><span>⌖ ${escapeHtml(event.venue)}</span><span>◷ ${escapeHtml(event.eventDate)}</span></div>
        <p class="event-description">TicketHub event · ${money(event.ticketPrice)} per seat</p>
        <div class="seat-meter"><span style="width:${percent}%"></span></div>
        <div class="seat-caption"><span>${booked}/${event.totalSeats} booked</span><strong>${money(event.ticketPrice)}</strong></div>
        <div class="event-actions">
          ${state.role === 'CUSTOMER' ? `<button class="small-button primary" data-book="${escapeHtml(event.id)}" ${event.availableSeats < 1 ? 'disabled' : ''}>Reserve seats</button>` : ''}
          ${editable ? `<button class="small-button" data-edit="${escapeHtml(event.id)}">Edit</button>` : ''}
          ${state.role === 'ADMIN' ? `<button class="small-button danger" data-delete-event="${escapeHtml(event.id)}">Delete</button>` : ''}
        </div>
      </article>`;
    }).join('');
  }

  async function loadReservations() {
    const customer = state.role === 'CUSTOMER';
    state.reservations = await api(customer ? '/api/reservations/my' : '/api/reservations');
    const container = $('#reservations-list');
    $('#reservations-heading').textContent = customer ? 'My reservations' : 'Event reservations';
    if (!state.reservations.length) {
      container.innerHTML = '<div class="empty-state">No confirmed reservations to show.</div>';
      return;
    }
    container.innerHTML = state.reservations.map(reservation => {
      const event = state.events.find(item => item.id === reservation.eventId);
      const title = event ? event.name : `Event ${reservation.eventId}`;
      const customerActions = state.role === 'CUSTOMER';
      return `<article class="reservation-card">
        <div><h3>${escapeHtml(title)}</h3><p>${customer ? 'Booking' : `Customer ${escapeHtml(reservation.userId)}`} · ${reservation.seats} seat${reservation.seats === 1 ? '' : 's'} · ${money(reservation.amount)}</p><p>Code ${escapeHtml(reservation.code)} · ${escapeHtml(reservation.status)}</p></div>
        ${customerActions || state.role === 'ADMIN' ? `<div class="reservation-actions"><button class="small-button" data-update-reservation="${escapeHtml(reservation.id)}">Change seats</button><button class="small-button danger" data-cancel-reservation="${escapeHtml(reservation.id)}">Cancel</button></div>` : ''}
      </article>`;
    }).join('');
  }

  async function loadAdmin() {
    const [stats, users] = await Promise.all([api('/api/admin/stats'), api('/api/admin/users')]);
    $('#stats-list').innerHTML = [
      ['Users', stats.totalUsers],
      ['Events', stats.totalEvents],
      ['Tickets sold', stats.ticketsSold],
      ['Revenue', money(stats.revenue)]
    ].map(([label, value]) => `<div class="stat-card"><span>${label}</span><strong>${value}</strong></div>`).join('');
    $('#users-list').innerHTML = users.map(user => `<article class="user-card">
      <div><h3>${escapeHtml(user.fullName)}</h3><p>@${escapeHtml(user.username)} · <span class="role-pill">${escapeHtml(user.role)}</span></p></div>
      <div class="button-row"><button class="small-button" data-edit-user="${escapeHtml(user.id)}">Edit</button><button class="small-button danger" data-delete-user="${escapeHtml(user.id)}">Delete</button></div>
    </article>`).join('');
  }

  function selectView(view) {
    state.view = view;
    document.querySelectorAll('.tab').forEach(tab => tab.classList.toggle('active', tab.dataset.view === view));
    document.querySelectorAll('.content-view').forEach(section => section.classList.toggle('hidden', section.id !== `${view}-view`));
    if (view === 'jwt') showToken();
    if (view === 'reservations') loadReservations().catch(error => showNotice(error.message, true));
    if (view === 'admin' && state.role === 'ADMIN') loadAdmin().catch(error => showNotice(error.message, true));
  }

  function showToken() {
    $('#token-value').value = state.token;
    $('#jwt-output').textContent = 'Your decoded token details will appear here.';
  }

  function decodePayload(token) {
    const segment = token.split('.')[1];
    if (!segment) throw new Error('This token does not have a JWT payload.');
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(Array.from(atob(normalized), char =>
      `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`).join('')));
  }

  function money(amount) {
    const value = Number(amount || 0);
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'LKR', maximumFractionDigits: 2 }).format(value);
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }

  document.querySelectorAll('.auth-tab').forEach(button =>
    button.addEventListener('click', () => setAuthMode(button.dataset.authMode)));
  document.querySelectorAll('.demo-button').forEach(button => button.addEventListener('click', () => {
    setAuthMode('login');
    $('#auth-form').elements.username.value = button.dataset.username;
    $('#auth-form').elements.password.value = button.dataset.password;
  }));
  $('#auth-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const registering = state.authMode === 'register';
    const payload = {
      username: form.get('username').trim(),
      password: form.get('password'),
      ...(registering ? { fullName: form.get('fullName').trim() } : {})
    };
    showFormMessage('');
    try {
      if (registering) {
        await api('/api/auth/register', { method: 'POST', body: payload, token: '' });
        setAuthMode('login');
        $('#auth-form').elements.username.value = payload.username;
        showFormMessage('Account created. Sign in with your new credentials.');
        return;
      }
      const data = await api('/api/auth/login', { method: 'POST', body: payload, token: '' });
      state.token = data.token;
      localStorage.setItem('tickethub.token', state.token);
      enterApp({ username: data.username, role: data.role });
    } catch (error) {
      showFormMessage(`${error.message}${error.status === 409 ? ' (conflict)' : ''}`);
    }
  });
  document.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => selectView(button.dataset.view)));
  $('#search-form').addEventListener('submit', event => {
    event.preventDefault();
    loadEvents(new FormData(event.currentTarget).get('keyword')).catch(error => showNotice(error.message, true));
  });
  $('#new-event').addEventListener('click', () => openEventDialog());
  $('#cancel-event').addEventListener('click', () => $('#event-dialog').close());
  $('#event-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const id = form.get('id');
    const payload = {
      name: form.get('name').trim(),
      venue: form.get('venue').trim(),
      eventDate: form.get('eventDate'),
      totalSeats: Number(form.get('totalSeats')),
      ticketPrice: Number(form.get('ticketPrice'))
    };
    try {
      await api(id ? `/api/events/${encodeURIComponent(id)}` : '/api/events', { method: id ? 'PUT' : 'POST', body: payload });
      $('#event-dialog').close();
      await loadEvents();
      showNotice(id ? 'Event updated.' : 'Event created.');
    } catch (error) { showNotice(error.message, true); }
  });
  $('#events-list').addEventListener('click', async event => {
    const bookId = event.target.closest('[data-book]')?.dataset.book;
    const editId = event.target.closest('[data-edit]')?.dataset.edit;
    const deleteId = event.target.closest('[data-delete-event]')?.dataset.deleteEvent;
    if (bookId) {
      const input = window.prompt('How many seats? Choose between 1 and 10.', '2');
      if (input === null) return;
      const seats = Number(input);
      if (!Number.isInteger(seats) || seats < 1) {
        window.alert('Enter a whole number of at least 1 seat.');
        return;
      }
      const selectedEvent = state.events.find(item => item.id === bookId);
      if (selectedEvent && seats > selectedEvent.availableSeats) {
        const message = `Only ${selectedEvent.availableSeats} seat${selectedEvent.availableSeats === 1 ? ' is' : 's are'} available.`;
        window.alert(message);
        showNotice(message, true);
        return;
      }
      if (seats > 10) {
        window.alert('You can book at most 10 seats per reservation.');
        return;
      }
      try {
        await api('/api/reservations', { method: 'POST', body: { eventId: bookId, seats } });
        await loadEvents();
        showNotice('Reservation confirmed.');
      } catch (error) {
        const message = error.message.includes('Not enough seats available')
          ? 'Those seats were just taken. Refresh the events and choose fewer seats.'
          : error.message;
        window.alert(message);
        showNotice(message, true);
      }
    }
    if (editId) {
      const item = state.events.find(value => value.id === editId);
      if (item) openEventDialog(item);
    }
    if (deleteId && window.confirm('Delete this event? Events with confirmed reservations cannot be deleted.')) {
      try {
        await api(`/api/events/${encodeURIComponent(deleteId)}`, { method: 'DELETE' });
        await loadEvents();
        showNotice('Event deleted.');
      } catch (error) { showNotice(error.message, true); }
    }
  });
  $('#reservations-list').addEventListener('click', async event => {
    const updateId = event.target.closest('[data-update-reservation]')?.dataset.updateReservation;
    const cancelId = event.target.closest('[data-cancel-reservation]')?.dataset.cancelReservation;
    if (updateId) {
      const reservation = state.reservations.find(item => item.id === updateId);
      const seats = Number(window.prompt('Enter the new number of seats (1-10).', String(reservation?.seats || 1)));
      if (!Number.isInteger(seats) || seats < 1 || seats > 10) return;
      try {
        await api(`/api/reservations/${encodeURIComponent(updateId)}`, { method: 'PUT', body: { seats } });
        await loadEvents();
        await loadReservations();
        showNotice('Reservation updated and seat availability refreshed.');
      } catch (error) { showNotice(error.message, true); }
    }
    if (cancelId && window.confirm('Cancel this reservation and release its seats?')) {
      try {
        await api(`/api/reservations/${encodeURIComponent(cancelId)}`, { method: 'DELETE' });
        await loadEvents();
        await loadReservations();
        showNotice('Reservation cancelled; seats are available again.');
      } catch (error) { showNotice(error.message, true); }
    }
  });
  $('#users-list').addEventListener('click', async event => {
    const userId = event.target.closest('[data-edit-user]')?.dataset.editUser;
    const deleteId = event.target.closest('[data-delete-user]')?.dataset.deleteUser;
    if (userId) {
      const users = await api('/api/admin/users');
      const user = users.find(item => item.id === userId);
      if (!user) return;
      const fullName = window.prompt('Full name', user.fullName);
      if (fullName === null) return;
      const role = window.prompt('Role: CUSTOMER, ORGANIZER, or ADMIN', user.role);
      if (role === null) return;
      const password = window.prompt('New password (leave blank to keep current password)', '');
      const normalizedRole = role.trim().toUpperCase();
      if (!['CUSTOMER', 'ORGANIZER', 'ADMIN'].includes(normalizedRole)) {
        showNotice('Role must be CUSTOMER, ORGANIZER, or ADMIN.', true);
        return;
      }
      try {
        await api(`/api/admin/users/${encodeURIComponent(userId)}`, {
          method: 'PUT',
          body: { fullName: fullName.trim(), role: normalizedRole, ...(password ? { password } : {}) }
        });
        await loadAdmin();
        showNotice('User updated.');
      } catch (error) { showNotice(error.message, true); }
    }
    if (deleteId && window.confirm('Delete this user? Your account and users with confirmed reservations cannot be deleted.')) {
      try {
        await api(`/api/admin/users/${encodeURIComponent(deleteId)}`, { method: 'DELETE' });
        await loadAdmin();
        showNotice('User deleted.');
      } catch (error) { showNotice(error.message, true); }
    }
  });
  $('#decode-token').addEventListener('click', () => {
    try { $('#jwt-output').textContent = JSON.stringify(decodePayload(state.token), null, 2); }
    catch (error) { $('#jwt-output').textContent = error.message; }
  });
  $('#tamper-token').addEventListener('click', async () => {
    if (!state.token) return;
    const parts = state.token.split('.');
    if (parts.length !== 3) {
      $('#jwt-output').textContent = 'The stored value is not a three-part JWT.';
      return;
    }
    const changed = parts[1].slice(0, -1) + (parts[1].slice(-1) === 'A' ? 'B' : 'A');
    const tampered = `${parts[0]}.${changed}.${parts[2]}`;
    $('#jwt-output').textContent = 'Sending a request with an altered JWT...';
    try {
      await api('/api/events', { token: tampered });
      $('#jwt-output').textContent = 'The request unexpectedly succeeded. Check server-side JWT validation.';
    } catch (error) {
      $('#jwt-output').textContent = `Tampered token rejected: HTTP ${error.status || 'error'} — ${error.message}\nThe signature no longer matches the token payload. Your saved token was not changed.`;
    }
  });

  function openEventDialog(event = null) {
    const form = $('#event-form');
    form.reset();
    form.elements.id.value = event?.id || '';
    form.elements.name.value = event?.name || '';
    form.elements.venue.value = event?.venue || '';
    form.elements.eventDate.value = event?.eventDate || '';
    form.elements.totalSeats.value = event?.totalSeats || '';
    form.elements.ticketPrice.value = event?.ticketPrice || '';
    $('#event-dialog-title').textContent = event ? 'Edit event' : 'New event';
    $('#event-dialog').showModal();
  }

  async function restoreSession() {
    if (!state.token) return;
    try {
      const user = await api('/api/auth/me');
      enterApp(user);
    } catch (_) {
      localStorage.removeItem('tickethub.token');
      state.token = '';
    }
  }

  setAuthMode('login');
  restoreSession();
})();
