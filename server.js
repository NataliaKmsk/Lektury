const express = require('express');
const axios = require('axios');
const NodeCache = require('node-cache');

const app = express();
const PORT = 3000;
const myCache = new NodeCache({ stdTTL: 3600 });

app.use(express.static('public'));

let bazaLektur = [];

// --- STRATEGIA: SEED DATA (Dane zapasowe) ---
// "Baza Awaryjna" na wypadek braku internetu.
const BACKUP_DATA = [
    "lalka", "krzyzacy", "przedwiosnie", "wesele", "pan-tadeusz", "dziady", 
    "kordian", "cierpienia-mlodego-wertera", "zbrodnia-i-kara", "sklepy-cynamonowe", 
    "ferydurke", "granica", "ludzie-bezdomni", "chlope", "potop", "qu-vadis",
    "ogniem-i-mieczem", "balladyna", "nie-boska-komedia", "treny", "fraszki",
    "piesni", "kazania-sejmowe", "zemsta", "krzyzacy-tom-pierwszy", "faraon",
    "w-pustyni-i-w-puszczy", "janko-muzykant", "katarynka", "kamizelka",
    "gloria-victis", "rozdziobia-nas-kruki-i-wrony", "siilaczka", "syzyfowe-prace",
    "dym", "nasza-szkapa", "mendel-gdanski", "moralnosc-pani-dulskiej",
    "aniol-stroz", "doktor-piotr", "ech-lesne", "wierna-rzeka", "krzyzacy-tom-drugi",
    "krzyzacy-tom-trzeci", "przy-torze-kolejowym", "sachem"
];

const epokiDoPobrania = ["romantyzm", "pozytywizm", "mloda-polska", "dwudziestolecie-miedzywojenne"];

async function budujBazeLektur() {
    console.log("⏳ ROZGRZEWANIE SERWERA...");
    
    let wszystkieKsiazki = [];

    // Próbujemy pobrać z sieci (z timeoutem 5s)
    const axiosConfig = { timeout: 5000, headers: { 'User-Agent': 'NodeJS Student App' } };

    const obietnice = epokiDoPobrania.map(epoka => 
        axios.get(`https://wolnelektury.pl/api/epochs/${epoka}/`, axiosConfig)
            .catch(() => null) 
    );

    try {
        const odpowiedzi = await Promise.all(obietnice);
        odpowiedzi.forEach(response => {
            if (response && response.data && response.data.books) {
                const ksiazkiZEpoki = response.data.books.map(k => k.slug);
                wszystkieKsiazki = [...wszystkieKsiazki, ...ksiazkiZEpoki];
            }
        });
    } catch (err) {
        console.log("⚠️ Błąd sieci (ignoruję).");
    }

    // --- DECYZJA SYSTEMOWA ---
    if (wszystkieKsiazki.length > 0) {
        bazaLektur = [...new Set(wszystkieKsiazki)];
        console.log(`✅ TRYB ONLINE: Pobrano ${bazaLektur.length} książek z API.`);
    } else {
        // Fallback do naszej dużej listy
        bazaLektur = BACKUP_DATA;
        console.log(`⚠️ TRYB OFFLINE/BACKUP: Używam wbudowanej bazy (${bazaLektur.length} książek).`);
        console.log(`   (Aplikacja będzie działać poprawnie!)`);
    }
}

async function pobierzLosowaKsiazke(proby = 3) {
    // Zabezpieczenie: jeśli baza jest pusta
    if (!bazaLektur || bazaLektur.length === 0) bazaLektur = BACKUP_DATA;

    const losowySlug = bazaLektur[Math.floor(Math.random() * bazaLektur.length)];
    
    const cachedData = myCache.get(losowySlug);
    if (cachedData) return { data: cachedData, source: 'cache' };

    try {
        console.log(`🎲 Losuję: ${losowySlug}`);
        const response = await axios.get(`https://wolnelektury.pl/api/books/${losowySlug}/`, { timeout: 4000 });
        const pelneDane = response.data;

        let audioUrl = null;
        if (pelneDane.media) {
            const znalezioneMp3 = pelneDane.media.find(plik => plik.url.endsWith('.mp3'));
            if (znalezioneMp3) audioUrl = znalezioneMp3.url;
        }

        const fiszkaDTO = {
            slug: losowySlug,
            title: pelneDane.title,
            author: pelneDane.authors[0] ? pelneDane.authors[0].name : "Autor nieznany",
            epoch: pelneDane.epochs[0] ? pelneDane.epochs[0].name : "Inne",
            cover: pelneDane.cover_thumb || "https://wolnelektury.pl/media/book/cover/lalka.jpg", // Awaryjna okładka
            audio: audioUrl
        };

        myCache.set(losowySlug, fiszkaDTO);
        return { data: fiszkaDTO, source: 'api' };

    } catch (error) {
        console.error(`⚠️ Błąd dla ${losowySlug}. Ponawiam...`);
        if (proby > 1) return await pobierzLosowaKsiazke(proby - 1);
        throw error;
    }
}

app.get('/api/losuj', async (req, res) => {
    try {
        const wynik = await pobierzLosowaKsiazke();
        res.json(wynik.data);
    } catch (error) {
        // Jeśli nawet losowanie pojedynczej książki padnie
        res.status(500).json({ 
            title: "Błąd sieci", 
            author: "Sprawdź internet", 
            epoch: "Smutna rzeczywistość",
            cover: "",
            audio: null
        });
    }
});

budujBazeLektur().then(() => {
    app.listen(PORT, () => {
        console.log(`🚀 Aplikacja gotowa: http://localhost:${PORT}`);
    });
});