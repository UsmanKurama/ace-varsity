
    (function() {
      // ---------- COURSE DATA ----------
      const courses = [
        { id: 1, title: "Introduction to Programming", code: "CSC 101", department: "Computer Science", level: "100", progress: 65, description: "Learn Python fundamentals and problem-solving." },
        { id: 2, title: "Data Structures", code: "CSC 202", department: "Computer Science", level: "200", progress: 40, description: "Stacks, queues, trees, and algorithms." },
        { id: 3, title: "Calculus I", code: "MTH 101", department: "Mathematics", level: "100", progress: 80, description: "Limits, derivatives, and integrals." },
        { id: 4, title: "Linear Algebra", code: "MTH 202", department: "Mathematics", level: "200", progress: 20, description: "Vectors, matrices, eigenvalues." },
        { id: 5, title: "Mechanics", code: "PHY 101", department: "Physics", level: "100", progress: 55, description: "Newtonian mechanics and motion." },
        { id: 6, title: "Organic Chemistry", code: "CHM 201", department: "Chemistry", level: "200", progress: 70, description: "Carbon compounds and reactions." },
        { id: 7, title: "Artificial Intelligence", code: "CSC 401", department: "Computer Science", level: "400", progress: 30, description: "Machine learning and neural networks." },
        { id: 8, title: "Quantum Physics", code: "PHY 301", department: "Physics", level: "300", progress: 15, description: "Wave-particle duality and more." }
      ];

      // DOM Elements
      const resourceGrid = document.getElementById('resourceGrid');
      const searchInput = document.getElementById('searchInput');
      const departmentSelect = document.getElementById('departmentSelect');
      const levelSelect = document.getElementById('levelSelect');
      const resetBtn = document.getElementById('resetFiltersBtn');
      const noResultsMsg = document.getElementById('noResultsMessage');
      const hamburgerBtn = document.getElementById('hamburgerBtn');
      const navLinks = document.getElementById('navLinks');
      const darkModeToggle = document.getElementById('darkModeToggle');
      const lowDataBanner = document.getElementById('lowDataBanner');

      // State
      let currentFilters = {
        search: '',
        department: '',
        level: ''
      };

      // ---------- RENDER CARDS ----------
      function renderCards(filteredCourses) {
        if (!resourceGrid) return;
        
        if (filteredCourses.length === 0) {
          resourceGrid.innerHTML = '';
          if (noResultsMsg) noResultsMsg.style.display = 'block';
          return;
        }
        
        if (noResultsMsg) noResultsMsg.style.display = 'none';
        
        resourceGrid.innerHTML = filteredCourses.map(course => {
          const progress = course.progress || 0;
          return `
            <div class="card" data-course-id="${course.id}">
              <div style="display:flex; justify-content:space-between; align-items:start; margin-bottom:var(--space-sm);">
                <span class="tag">${course.department}</span>
                <span style="font-weight:700; color:var(--primary-blue);">${course.code}</span>
              </div>
              <h3 style="margin-bottom:0.25rem;">${course.title}</h3>
              <p style="font-size:0.9rem; color:var(--slate-light); margin-bottom:1rem;">${course.description}</p>
              <div style="margin-top:auto;">
                <div style="display:flex; justify-content:space-between; font-size:0.8rem; margin-bottom:4px;">
                  <span>Progress</span><span><strong>${progress}%</strong></span>
                </div>
                <div class="progress-bar">
                  <div class="progress-fill" style="width:${progress}%;"></div>
                </div>
                <button class="btn mt-2" style="width:100%;" onclick="alert('Continue learning: ${course.title}')">
                  📖 Continue
                </button>
              </div>
            </div>
          `;
        }).join('');
      }

      // ---------- FILTER LOGIC ----------
      function applyFilters() {
        const searchTerm = searchInput?.value.toLowerCase().trim() || '';
        const department = departmentSelect?.value || '';
        const level = levelSelect?.value || '';
        
        currentFilters.search = searchTerm;
        currentFilters.department = department;
        currentFilters.level = level;
        
        const filtered = courses.filter(course => {
          const matchSearch = searchTerm === '' || 
            course.title.toLowerCase().includes(searchTerm) || 
            course.code.toLowerCase().includes(searchTerm);
          const matchDept = department === '' || course.department === department;
          const matchLevel = level === '' || course.level === level;
          return matchSearch && matchDept && matchLevel;
        });
        
        renderCards(filtered);
      }

      function resetFilters() {
        if (searchInput) searchInput.value = '';
        if (departmentSelect) departmentSelect.value = '';
        if (levelSelect) levelSelect.value = '';
        applyFilters();
      }

      // ---------- EVENT LISTENERS ----------
      if (searchInput) searchInput.addEventListener('input', applyFilters);
      if (departmentSelect) departmentSelect.addEventListener('change', applyFilters);
      if (levelSelect) levelSelect.addEventListener('change', applyFilters);
      if (resetBtn) resetBtn.addEventListener('click', resetFilters);

      // Mobile menu toggle
      if (hamburgerBtn && navLinks) {
        hamburgerBtn.addEventListener('click', () => {
          const expanded = hamburgerBtn.getAttribute('aria-expanded') === 'true';
          hamburgerBtn.setAttribute('aria-expanded', !expanded);
          navLinks.classList.toggle('active');
        });
      }

      // Dark Mode Toggle
      function setDarkMode(isDark) {
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : '');
        if (darkModeToggle) {
          darkModeToggle.innerHTML = isDark ? '☀️ Light' : '🌙 Dark';
          darkModeToggle.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
        }
        localStorage.setItem('unimaidDarkMode', isDark ? 'enabled' : 'disabled');
      }

      function toggleDarkMode() {
        const current = document.documentElement.getAttribute('data-theme') === 'dark';
        setDarkMode(!current);
      }

      if (darkModeToggle) {
        darkModeToggle.addEventListener('click', toggleDarkMode);
        // Load preference
        const savedMode = localStorage.getItem('unimaidDarkMode');
        if (savedMode === 'enabled') {
          setDarkMode(true);
        } else {
          setDarkMode(false);
        }
      }

      // Simulate low data mode detection (optional banner)
      function checkLowDataMode() {
        if ('connection' in navigator && navigator.connection) {
          const connection = navigator.connection;
          if (connection.saveData || connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g') {
            if (lowDataBanner) lowDataBanner.classList.add('active');
          }
        }
      }
      checkLowDataMode();

      // Initial render
      renderCards(courses);
      
      // Expose reset for inline button in no results message
      window.resetFilters = resetFilters;
    })();