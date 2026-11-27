// --- CONFIGURATION FIREBASE ---
const firebaseConfig = {
  apiKey: "AIzaSyDVvRxbKqlck7-V5uDZcsGqYXx7rEmMt4g",
  authDomain: "rochersaintpierre1h.firebaseapp.com",
  projectId: "rochersaintpierre1h",
  storageBucket: "rochersaintpierre1h.firebasestorage.app",
  messagingSenderId: "12413486620",
  appId: "1:12413486620:web:baede780cf1e204dc681d9"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

function clientApp() {
  return {
    loginEmail: '',
    loginPassword: '',
    showPassword: false,
    loginError: '',
    isAuthenticated: false,
    reservation: null,

    donneesParAnnee: {},
    donnees: {
      taxeSejour: 1.87,
      prixMenage: 75,
      pctAcompte: 30,
      prixLinge: {
        litDoubleFacture: 20,
        litSimpleFacture: 18,
        servietteFacture: 8,
        tapisFacture: 8
      }
    },

    getDonneesForRes(res) {
      if (!res || !res.dateDebut) return this.donnees;
      const yr = res.dateDebut.split('-')[0];
      return (this.donneesParAnnee && this.donneesParAnnee[yr])
        ? this.donneesParAnnee[yr]
        : this.donnees;
    },

    login() {
      this.loginError = '';
      const emailClean = this.loginEmail.trim().toLowerCase();
      const passClean = this.loginPassword.trim();

      // 1. Lecture des données et tarifs par année depuis Firebase
      db.collection("locations").doc("rocher1H").get().then((doc) => {
        if (doc.exists) {
          const data = doc.data();
          if (data.donneesParAnnee) {
            this.donneesParAnnee = data.donneesParAnnee;
          }
          if (data.donnees) {
            this.donnees = { ...this.donnees, ...data.donnees };
          }
        }
      }).catch(() => {});

      // 2. Lecture des réservations
      db.collection("locations").doc("rocher1H").collection("reservations")
        .get()
        .then((snapshot) => {
          let userReservations = [];

          snapshot.forEach((doc) => {
            const data = doc.data();
            if (data.email && data.email.trim().toLowerCase() === emailClean) {
              userReservations.push(data);
            }
          });

          if (userReservations.length > 0) {
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            let validReservations = userReservations.filter(res => {
              if (!res.dateFin) return false;
              const [y, m, d] = res.dateFin.split('-').map(Number);
              const dateFin = new Date(y, m - 1, d);

              const expirationDate = new Date(dateFin);
              expirationDate.setDate(expirationDate.getDate() + 7);

              return today <= expirationDate;
            });

            if (validReservations.length > 0) {
              // Vérifie si le mot de passe correspond à RSP + JJMMAAAA d'une des réservations valides
              const matchedRes = validReservations.find(res => {
                if (!res.dateDebut) return false;
                const [y, m, d] = res.dateDebut.split('-');
                const expectedPass = `RSP${d}${m}${y}`;
                return passClean === expectedPass;
              });

              if (matchedRes) {
                this.reservation = matchedRes;
                this.isAuthenticated = true;
              } else {
                this.loginError = "Mot de passe incorrect.";
              }
            } else {
              this.loginError = "Votre accès a expiré.";
            }
          } else {
            this.loginError = "Aucune réservation trouvée avec cet e-mail.";
          }
        })
        .catch((err) => {
          console.error("Erreur Firestore :", err);
          this.loginError = "Erreur de connexion au serveur.";
        });
    },

    isBooking() {
      if (!this.reservation) return false;
      const orig = (this.reservation.origine || '').toLowerCase().trim();
      const code = (this.reservation.codeTarif || '').toLowerCase().trim();
      return orig === 'booking' || code === 'booking';
    },

    isPerso(res) {
      if (!res) return false;
      const fullName = ((res.nom || '') + ' ' + (res.prenom || '')).toLowerCase().trim();
      const reverseName = ((res.prenom || '') + ' ' + (res.nom || '')).toLowerCase().trim();
      return fullName === 'indispo perso' || reverseName === 'indispo perso' || res.codeTarif === 'perso';
    },

    hasLinge(res) {
      if (!res || this.isPerso(res)) return false;
      return (Number(res.nbLitDouble) || 0) > 0 ||
             (Number(res.nbLitSimple) || 0) > 0 ||
             (Number(res.nbServiette) || 0) > 0 ||
             (Number(res.nbTapis) || 0) > 0;
    },

    getLingeDetails(res, lang = 'fr') {
      if (!this.hasLinge(res)) return lang === 'fr' ? 'NON' : 'NO';
      const parts = [];
      if (Number(res.nbLitDouble) > 0) parts.push(`${res.nbLitDouble} ${lang === 'fr' ? 'Lit(s) double(s)' : 'Double bed(s)'}`);
      if (Number(res.nbLitSimple) > 0) parts.push(`${res.nbLitSimple} ${lang === 'fr' ? 'Lit(s) simple(s)' : 'Single bed(s)'}`);
      if (Number(res.nbServiette) > 0) parts.push(`${res.nbServiette} ${lang === 'fr' ? 'Serviette(s)' : 'Towel(s)'}`);
      if (Number(res.nbTapis) > 0) parts.push(`${res.nbTapis} ${lang === 'fr' ? 'Tapis/Torchon' : 'Bath mat/Tea towel'}`);
      return parts.join(', ');
    },

    calcNights(start, end) {
      if (!start || !end) return 0;
      const [y1, m1, d1] = start.split('-').map(Number);
      const [y2, m2, d2] = end.split('-').map(Number);
      return Math.max(0, Math.round((new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1)) / (1000 * 60 * 60 * 24)));
    },

    calcMenage(res) {
      const dSettings = this.getDonneesForRes(res);
      if (!res || res.forceMenageNon === 'oui' || res.codeTarif === 'perso') return 0;
      return ['public', 'libre', 'black'].includes(res.codeTarif || 'public')
        ? (Number(dSettings.prixMenage) || 0)
        : 0;
    },

    calcTaxeSejour(res) {
      const dSettings = this.getDonneesForRes(res);
      if (!res || ['perso', 'black', 'booking'].includes(res.codeTarif || 'public')) return 0;
      return this.calcNights(res.dateDebut, res.dateFin) * (Number(res.nbAdulte) || 0) * (Number(dSettings.taxeSejour) || 0);
    },

    calcLingeFacture(res) {
      if (!res || this.isPerso(res)) return 0;
      const dSettings = this.getDonneesForRes(res);
      const p = dSettings.prixLinge || { litDoubleFacture: 20, litSimpleFacture: 18, servietteFacture: 8, tapisFacture: 8 };
      return (Number(res.nbLitDouble) || 0) * (Number(p.litDoubleFacture) || 0) +
             (Number(res.nbLitSimple) || 0) * (Number(p.litSimpleFacture) || 0) +
             (Number(res.nbServiette) || 0) * (Number(p.servietteFacture) || 0) +
             (Number(res.nbTapis) || 0) * (Number(p.tapisFacture) || 0);
    },

    calcTotalSejour(res) {
      if (!res) return 0;
      return (Number(res.prixTotal) || 0) + this.calcMenage(res) + this.calcTaxeSejour(res) + this.calcLingeFacture(res);
    },

    calcAcompte(res) {
      if (!res) return 0;
      const dSettings = this.getDonneesForRes(res);
      const pct = (Number(dSettings.pctAcompte) || 30) / 100;
      return Math.ceil((Number(res.prixTotal) || 0) * pct);
    },

    calcResteAPayer(res) {
      if (!res) return 0;
      const total = this.calcTotalSejour(res);
      const paye = (Number(res.acompte) || 0) + (Number(res.soldePaye) || 0);
      return Math.max(0, total - paye);
    },

    getDueDate(dateDebut) {
      if (!dateDebut) return '';
      const [y, m, d] = dateDebut.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      date.setDate(date.getDate() - 30);
      const dd = String(date.getDate()).padStart(2, '0');
      const mm = String(date.getMonth() + 1).padStart(2, '0');
      const yyyy = date.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    },

    formatDate(dStr) {
      if (!dStr) return '';
      const [y, m, d] = dStr.split('-');
      return `${d}/${m}/${y}`;
    },

    formatCurrency(val) {
      return (Number(val) || 0).toFixed(2) + ' €';
    },

  downloadContratPDF() {
      if (!this.reservation || this.isBooking()) return;

      const originalScrollY = window.scrollY;
      window.scrollTo(0, 0);

      const element = document.getElementById('pdf-contrat-template');
      const prenom = this.reservation.prenom ? this.reservation.prenom + ' ' : '';
      const fileName = `Contrat-Rocher-Saint-Pierre-${prenom}${this.reservation.nom}.pdf`;

      const opt = {
        margin: 0,
        filename: fileName,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, scrollX: 0, scrollY: 0 },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'] }
      };

      html2pdf().set(opt).from(element).save().then(() => {
        window.scrollTo(0, originalScrollY);
      });
    },

    downloadRecapPDF() {
      if (!this.reservation || this.isBooking()) return;

      const originalScrollY = window.scrollY;
      window.scrollTo(0, 0);

      const element = document.getElementById('pdf-recap-template');
      const prenom = this.reservation.prenom ? this.reservation.prenom + ' ' : '';
      const fileName = `Recap-Paiement-${prenom}${this.reservation.nom}.pdf`;

      const opt = {
        margin: 0,
        filename: fileName,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, scrollX: 0, scrollY: 0 },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'] }
      };

      html2pdf().set(opt).from(element).save().then(() => {
        window.scrollTo(0, originalScrollY);
      });
    }
  }
}