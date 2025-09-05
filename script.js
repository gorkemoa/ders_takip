// YKS Ders Takip Sistemi - Gelişmiş Versiyon

// Basit IndexedDB sarmalayıcı (bulutsuz yerel DB)
class LocalDatabase {
    constructor(dbName = 'YKS_DERS_TAKIP_DB', storeName = 'app_state') {
        this.dbName = dbName;
        this.storeName = storeName;
        this.db = null;
        this.fixedKey = 'state';
    }

    open() {
        return new Promise((resolve, reject) => {
            if (this.db) return resolve(this.db);
            const request = indexedDB.open(this.dbName, 1);
            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains(this.storeName)) {
                    db.createObjectStore(this.storeName);
                }
            };
            request.onsuccess = (event) => {
                this.db = event.target.result;
                resolve(this.db);
            };
            request.onerror = () => reject(request.error);
        });
    }

    async getState() {
        try {
            await this.open();
            return await new Promise((resolve, reject) => {
                const tx = this.db.transaction(this.storeName, 'readonly');
                const store = tx.objectStore(this.storeName);
                const req = store.get(this.fixedKey);
                req.onsuccess = () => resolve(req.result || null);
                req.onerror = () => reject(req.error);
            });
        } catch (_) {
            return null;
        }
    }

    async setState(state) {
        try {
            await this.open();
            return await new Promise((resolve, reject) => {
                const tx = this.db.transaction(this.storeName, 'readwrite');
                const store = tx.objectStore(this.storeName);
                const req = store.put(state, this.fixedKey);
                req.onsuccess = () => resolve(true);
                req.onerror = () => reject(req.error);
            });
        } catch (_) {
            return false;
        }
    }
}

class YKSDersTakipSistemi {
    constructor() {
        this.db = new LocalDatabase();
        this.subjects = {
            'matematik': { total: 0, daily: 0, name: 'Matematik' },
            'okuma-anlama': { total: 0, daily: 0, name: 'Okuma Anlama' },
            'geometri': { total: 0, daily: 0, name: 'Geometri' },
            'kimya': { total: 0, daily: 0, name: 'Kimya' },
            'fizik': { total: 0, daily: 0, name: 'Fizik' },
            'biyoloji': { total: 0, daily: 0, name: 'Biyoloji' }
        };
        
        this.dailyThought = '';
        this.examDate = new Date('2025-06-14T09:00:00');
        this.savedRecords = [];
        
        this.init();
    }

    init() {
        this.loadData();
        this.bindEvents();
        this.startCountdown();
        this.updateDisplay();
        this.updateDailyDate();
        this.renderRecords();
        // IndexedDB'den varsa veriyi al ve UI'ı güncelle
        this.setupDatabase();
    }

    async setupDatabase() {
        try {
            await this.db.open();
            const dbState = await this.db.getState();
            if (dbState && typeof dbState === 'object') {
                // DB daha önce kullanılmış; DB'yi kaynak kabul et
                this.subjects = { ...this.subjects, ...dbState.subjects };
                this.dailyThought = dbState.dailyThought || '';
                this.savedRecords = Array.isArray(dbState.savedRecords) ? dbState.savedRecords : [];
                // UI güncelle
                document.getElementById('daily-thought').value = this.dailyThought;
                this.updateThoughtStatus();
                // Dinamik kartları oluştur (eksikse)
                Object.entries(this.subjects).forEach(([key, subject]) => {
                    if (!document.querySelector(`[data-subject="${key}"]`)) {
                        this.createSubjectCard(key, subject.name || key);
                    }
                });
                this.updateDisplay();
                this.renderRecords();
            } else {
                // İlk açılış: localStorage'daki veriyi DB'ye yaz
                const savedLS = localStorage.getItem('yks-ders-takip-v2');
                if (savedLS) {
                    try {
                        const parsed = JSON.parse(savedLS);
                        await this.db.setState(parsed);
                    } catch (_) {}
                } else {
                    // Hiç veri yoksa mevcut state'i DB'ye yaz
                    await this.db.setState({
                        subjects: this.subjects,
                        dailyThought: this.dailyThought,
                        savedRecords: this.savedRecords,
                        lastUpdate: new Date().toISOString()
                    });
                }
            }
        } catch (_) {
            // DB hatalarını sessizce yoksay (fallback localStorage çalışır)
        }
    }

    bindEvents() {
        // Tab navigation
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.switchTab(e.target.dataset.tab);
            });
        });

        // Daily thought
        document.getElementById('save-thought').addEventListener('click', () => {
            this.saveDailyThought();
        });

        document.getElementById('daily-thought').addEventListener('input', (e) => {
            this.dailyThought = e.target.value;
            this.updateThoughtStatus();
        });

        // Add subject form
        document.getElementById('add-subject-form').addEventListener('submit', (e) => {
            e.preventDefault();
            this.addSubject();
        });

        // Save progress button
        document.getElementById('save-progress').addEventListener('click', () => {
            this.saveProgress();
        });

        // Reset daily button
        document.getElementById('reset-daily').addEventListener('click', () => {
            this.resetDailyCounts();
        });

        // Clear records button (if exists)
        const clearRecordsBtn = document.getElementById('clear-records');
        if (clearRecordsBtn) {
            clearRecordsBtn.addEventListener('click', () => {
                this.clearRecords();
            });
        }
    }

    switchTab(tabName) {
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach(panel => panel.classList.remove('active'));

        document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
        document.getElementById(`${tabName}-tab`).classList.add('active');
    }

    increaseQuestion(subject) {
        this.subjects[subject].total++;
        this.subjects[subject].daily++;
        this.updateSubjectDisplay(subject);
        this.updateDailyTotal();
        this.saveData();
        this.animateNumber(subject);
    }

    decreaseQuestion(subject) {
        if (this.subjects[subject].total > 0) {
            this.subjects[subject].total--;
            if (this.subjects[subject].daily > 0) {
                this.subjects[subject].daily--;
            }
            this.updateSubjectDisplay(subject);
            this.updateDailyTotal();
            this.saveData();
            this.animateNumber(subject);
        }
    }

    updateSubjectDisplay(subject) {
        const card = document.querySelector(`[data-subject="${subject}"]`);
        if (!card) return;
        
        // Büyük sayı: GÜNLÜK, Üstteki küçük rozet: TOPLAM
        const bigDailyCountEl = card.querySelector('.question-count');
        const smallTotalBadgeEl = card.querySelector('.daily-count');
        
        if (bigDailyCountEl) {
            bigDailyCountEl.textContent = this.subjects[subject].daily;
        }
        if (smallTotalBadgeEl) {
            smallTotalBadgeEl.textContent = this.subjects[subject].total;
        }
    }

    updateDisplay() {
        Object.keys(this.subjects).forEach(subject => {
            this.updateSubjectDisplay(subject);
        });
        this.updateDailyTotal();
    }

    updateDailyTotal() {
        const dailyTotal = Object.values(this.subjects).reduce((sum, subject) => sum + subject.daily, 0);
        const dailyTotalElement = document.getElementById('daily-total');
        dailyTotalElement.textContent = dailyTotal;
        
        if (dailyTotal > 0) {
            dailyTotalElement.classList.add('updated');
            setTimeout(() => dailyTotalElement.classList.remove('updated'), 600);
        }
    }

    animateNumber(subject) {
        const questionCount = document.querySelector(`[data-subject="${subject}"] .question-count`);
        questionCount.classList.add('updated');
        setTimeout(() => questionCount.classList.remove('updated'), 600);
    }

    startCountdown() {
        this.updateCountdown();
        setInterval(() => {
            this.updateCountdown();
        }, 1000);
    }

    updateCountdown() {
        const now = new Date();
        const timeLeft = this.examDate - now;

        if (timeLeft > 0) {
            const days = Math.floor(timeLeft / (1000 * 60 * 60 * 24));
            const hours = Math.floor((timeLeft % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
            const minutes = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));
            const seconds = Math.floor((timeLeft % (1000 * 60)) / 1000);

            document.getElementById('days').textContent = days;
            document.getElementById('hours').textContent = hours;
            document.getElementById('minutes').textContent = minutes;
            document.getElementById('seconds').textContent = seconds;
        } else {
            document.getElementById('days').textContent = '0';
            document.getElementById('hours').textContent = '0';
            document.getElementById('minutes').textContent = '0';
            document.getElementById('seconds').textContent = '0';
        }
    }

    updateDailyDate() {
        const today = new Date();
        const options = { 
            day: 'numeric', 
            month: 'long', 
            year: 'numeric' 
        };
        const dateString = today.toLocaleDateString('tr-TR', options);
        document.getElementById('daily-date').textContent = `${dateString} tarihinde çözülen sorular`;
    }

    saveDailyThought() {
        const thoughtText = document.getElementById('daily-thought').value.trim();
        if (thoughtText) {
            this.dailyThought = thoughtText;
            this.saveData();
            this.updateThoughtStatus();
            this.showNotification('Günlük düşünce kaydedildi!', 'success');
        } else {
            this.showNotification('Lütfen bir düşünce yazın!', 'warning');
        }
    }

    updateThoughtStatus() {
        const statusElement = document.querySelector('.thought-status');
        if (this.dailyThought) {
            statusElement.textContent = 'Kaydedildi';
            statusElement.style.color = '#27ae60';
        } else {
            statusElement.textContent = 'Henüz kaydedilmedi';
            statusElement.style.color = '#95a5a6';
        }
    }

    saveData() {
        const data = {
            subjects: this.subjects,
            dailyThought: this.dailyThought,
            savedRecords: this.savedRecords,
            lastUpdate: new Date().toISOString()
        };
        localStorage.setItem('yks-ders-takip-v2', JSON.stringify(data));
        // IndexedDB'ye de yaz (async, beklemeye gerek yok)
        if (this.db) {
            this.db.setState(data);
        }
    }

    loadData() {
        const saved = localStorage.getItem('yks-ders-takip-v2');
        if (saved) {
            try {
                const data = JSON.parse(saved);
                this.subjects = { ...this.subjects, ...data.subjects };
                this.dailyThought = data.dailyThought || '';
                this.savedRecords = data.savedRecords || [];
                
                document.getElementById('daily-thought').value = this.dailyThought;
                this.updateThoughtStatus();
                
                // Recreate dynamic subject cards
                Object.entries(this.subjects).forEach(([key, subject]) => {
                    if (!document.querySelector(`[data-subject="${key}"]`)) {
                        this.createSubjectCard(key, subject.name);
                    }
                });
            } catch (e) {
                console.error('Veri yüklenirken hata oluştu:', e);
            }
        }
    }

    showNotification(message, type = 'info') {
        document.querySelectorAll('.notification').forEach(n => n.remove());

        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.innerHTML = `
            <i class="fas fa-${this.getNotificationIcon(type)}"></i>
            <span>${message}</span>
        `;

        if (!document.getElementById('notification-styles')) {
            const style = document.createElement('style');
            style.id = 'notification-styles';
            style.textContent = `
                .notification {
                    position: fixed;
                    top: 20px;
                    right: 20px;
                    padding: 15px 20px;
                    border-radius: 8px;
                    color: white;
                    font-weight: 600;
                    z-index: 10000;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    box-shadow: 0 8px 25px rgba(0,0,0,0.2);
                    animation: slideIn 0.3s ease;
                }
                .notification-success { background: #27ae60; }
                .notification-error { background: #e74c3c; }
                .notification-warning { background: #f39c12; color: #333; }
                .notification-info { background: #3498db; }
                @keyframes slideIn {
                    from { transform: translateX(100%); opacity: 0; }
                    to { transform: translateX(0); opacity: 1; }
                }
            `;
            document.head.appendChild(style);
        }

        document.body.appendChild(notification);

        setTimeout(() => {
            notification.style.animation = 'slideIn 0.3s ease reverse';
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }

    getNotificationIcon(type) {
        const icons = {
            success: 'check-circle',
            error: 'exclamation-circle',
            warning: 'exclamation-triangle',
            info: 'info-circle'
        };
        return icons[type] || 'info-circle';
    }

    addSubject() {
        const subjectName = document.getElementById('new-subject-name').value.trim();
        if (!subjectName) {
            this.showNotification('Lütfen ders adı girin!', 'warning');
            return;
        }

        const subjectKey = subjectName.toLowerCase().replace(/\s+/g, '-');
        
        if (this.subjects[subjectKey]) {
            this.showNotification('Bu ders zaten mevcut!', 'warning');
            return;
        }

        this.subjects[subjectKey] = {
            total: 0,
            daily: 0,
            name: subjectName
        };

        this.createSubjectCard(subjectKey, subjectName);
        this.saveData();
        document.getElementById('new-subject-name').value = '';
        this.showNotification(`${subjectName} dersi eklendi!`, 'success');
    }

    createSubjectCard(subjectKey, subjectName) {
        const subjectsGrid = document.getElementById('subjects-grid');
        const subjectCard = document.createElement('div');
        subjectCard.className = 'subject-card';
        subjectCard.setAttribute('data-subject', subjectKey);
        
        const colors = ['#e74c3c', '#27ae60', '#3498db', '#f39c12', '#e91e63', '#9b59b6'];
        const randomColor = colors[Math.floor(Math.random() * colors.length)];
        
        subjectCard.innerHTML = `
            <div class="subject-header">
                <span class="subject-name">${subjectName}</span>
                <span class="daily-count">0</span>
            </div>
            <div class="subject-main">
                <span class="question-count">0</span>
                <span class="question-label">soru</span>
            </div>
            <div class="subject-controls">
                <button class="btn-decrease" onclick="dersTakip.decreaseQuestion('${subjectKey}')">
                    <i class="fas fa-minus"></i>
                </button>
                <button class="btn-increase" onclick="dersTakip.increaseQuestion('${subjectKey}')">
                    <i class="fas fa-plus"></i>
                </button>
            </div>
            <div class="subject-actions">
                <button class="btn-edit" onclick="dersTakip.editSubject('${subjectKey}')">
                    <i class="fas fa-edit"></i>
                </button>
                <button class="btn-delete" onclick="dersTakip.deleteSubject('${subjectKey}')">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        `;
        
        subjectCard.style.setProperty('--subject-color', randomColor);
        subjectCard.style.borderTop = `4px solid ${randomColor}`;
        
        subjectsGrid.appendChild(subjectCard);
    }

    editSubject(subjectKey) {
        const subject = this.subjects[subjectKey];
        if (!subject) return;

        const newName = prompt('Yeni ders adı:', subject.name);
        if (newName && newName.trim() && newName.trim() !== subject.name) {
            const newKey = newName.toLowerCase().replace(/\s+/g, '-');
            
            if (this.subjects[newKey] && newKey !== subjectKey) {
                this.showNotification('Bu ders adı zaten kullanılıyor!', 'warning');
                return;
            }

            // Update subject data
            this.subjects[newKey] = {
                total: subject.total,
                daily: subject.daily,
                name: newName.trim()
            };

            if (newKey !== subjectKey) {
                delete this.subjects[subjectKey];
            }

            // Update display
            const card = document.querySelector(`[data-subject="${subjectKey}"]`);
            if (card) {
                card.setAttribute('data-subject', newKey);
                card.querySelector('.subject-name').textContent = newName.trim();
                
                // Update onclick handlers
                card.querySelector('.btn-decrease').setAttribute('onclick', `dersTakip.decreaseQuestion('${newKey}')`);
                card.querySelector('.btn-increase').setAttribute('onclick', `dersTakip.increaseQuestion('${newKey}')`);
                card.querySelector('.btn-edit').setAttribute('onclick', `dersTakip.editSubject('${newKey}')`);
                card.querySelector('.btn-delete').setAttribute('onclick', `dersTakip.deleteSubject('${newKey}')`);
            }

            this.saveData();
            this.showNotification('Ders adı güncellendi!', 'success');
        }
    }

    deleteSubject(subjectKey) {
        const subject = this.subjects[subjectKey];
        if (!subject) return;

        if (confirm(`${subject.name} dersini silmek istediğinizden emin misiniz?`)) {
            delete this.subjects[subjectKey];
            
            const card = document.querySelector(`[data-subject="${subjectKey}"]`);
            if (card) {
                card.remove();
            }

            this.saveData();
            this.updateDailyTotal();
            this.showNotification(`${subject.name} dersi silindi!`, 'info');
        }
    }

    saveProgress() {
        const dailyTotal = Object.values(this.subjects).reduce((sum, subject) => sum + subject.daily, 0);
        
        if (dailyTotal === 0) {
            this.showNotification('Kaydedilecek soru bulunamadı!', 'warning');
            return;
        }

        const record = {
            id: Date.now(),
            date: new Date().toISOString(),
            subjects: JSON.parse(JSON.stringify(this.subjects)),
            dailyTotal: dailyTotal,
            thought: this.dailyThought
        };

        this.savedRecords.unshift(record);
        this.renderRecords();
        
        // Günlük sayıları otomatik sıfırla
        Object.keys(this.subjects).forEach(subjectKey => {
            console.log(`Sıfırlanıyor: ${subjectKey}, Eski değer: ${this.subjects[subjectKey].daily}`);
            this.subjects[subjectKey].daily = 0;
            console.log(`Yeni değer: ${this.subjects[subjectKey].daily}`);
            // Her ders kartını ayrı ayrı güncelle
            this.updateSubjectDisplay(subjectKey);
        });
        
        this.updateDailyTotal();
        this.saveData();
        this.showNotification('İlerleme kaydedildi ve günlük sayılar sıfırlandı!', 'success');
    }

    resetDailyCounts() {
        if (confirm('Günlük sayıları sıfırlamak istediğinizden emin misiniz?')) {
            Object.keys(this.subjects).forEach(subjectKey => {
                this.subjects[subjectKey].daily = 0;
            });
            
            this.updateDisplay();
            this.saveData();
            this.showNotification('Günlük sayılar sıfırlandı!', 'info');
        }
    }

    renderRecords() {
        const recordsList = document.getElementById('records-list');
        
        if (this.savedRecords.length === 0) {
            recordsList.innerHTML = `
                <div class="empty-records">
                    <i class="fas fa-inbox"></i>
                    <p>Henüz kayıt bulunmuyor</p>
                </div>
            `;
            return;
        }

        recordsList.innerHTML = this.savedRecords.map(record => {
            const date = new Date(record.date);
            const dateString = date.toLocaleDateString('tr-TR', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });

            const subjectsHtml = Object.entries(record.subjects)
                .filter(([key, subject]) => subject.daily > 0)
                .map(([key, subject]) => `
                    <div class="record-subject">
                        <div class="record-subject-name">${subject.name || key}</div>
                        <div class="record-subject-count">${subject.daily}</div>
                    </div>
                `).join('');

            return `
                <div class="record-item">
                    <div class="record-header">
                        <div class="record-date">${dateString}</div>
                        <div class="record-total">${record.dailyTotal} soru</div>
                    </div>
                    <div class="record-subjects">
                        ${subjectsHtml}
                    </div>
                </div>
            `;
        }).join('');
    }

    clearRecords() {
        if (confirm('Tüm kayıtları silmek istediğinizden emin misiniz? Bu işlem geri alınamaz!')) {
            this.savedRecords = [];
            this.renderRecords();
            this.saveData();
            this.showNotification('Tüm kayıtlar silindi!', 'info');
        }
    }
}

// Initialize the application
document.addEventListener('DOMContentLoaded', () => {
    window.dersTakip = new YKSDersTakipSistemi();
    
    if (!localStorage.getItem('yks-ders-takip-v2')) {
        setTimeout(() => {
            window.dersTakip.showNotification('Hoş geldiniz! +/- butonlarını kullanarak soru sayılarınızı takip edebilirsiniz.', 'info');
        }, 1000);
    }
});
