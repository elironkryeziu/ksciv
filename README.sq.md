# Kosovo Civ (shqip)

Një hartë e Kosovës në stilin e lojës Civilization, e ndërtuar nga të dhëna publike reale. Është faqe statike pa server:
çdo numër llogaritet paraprakisht nga procesi në Python dhe ruhet në `public/data/`.

Përmban: terrenin në një rrjet me 5.585 gjashtëkëndësha 1,5 km; 38 qytete me zona dhe ar (BPV e vlerësuar);
17 lente të dhënash; mrekulli natyrore dhe kulturore të renditura me një rregull; pamjen e qytetit; gjashtë këshilltarë;
Eksploruesin (tabelë dhe grafik për çdo kolonë komunale); panelin e burimeve.

Gjuha: butoni **EN / SQ** lart djathtas. Zgjedhja ruhet; shfletuesit në shqip hapen në shqip. Mund të përdorni edhe `?lang=sq`.
Emrat e vendeve shfaqen në shqip dhe serbisht në të dyja gjuhët.

```
make data    # procesi i të dhënave: shkarkim -> rrjet -> terren -> OSM -> ASK -> popullsi -> ekonomi -> lente -> ... -> teste
make dev     # serveri i zhvillimit (Vite) për /app
make build   # faqja statike në dist/; GitHub Pages me .github/workflows/pages.yml
```

- Burimet, vitet dhe licencat: [SOURCES.md](SOURCES.md) (në anglisht; në aplikacion edhe në shqip)
- Metodat: [docs/METHODS.md](docs/METHODS.md)
- Përmbledhja e lenteve: [docs/lens_summary.md](docs/lens_summary.md)

Ari është **vlerësim**: Kosova nuk publikon BPV sipas komunave. Totali është i barabartë me BPV-në e ASK për 2024.
Licencat: të dhënat nga OpenStreetMap janë ODbL; shtresa e tërmeteve (GEM) është CC BY-NC-SA, prandaj faqja duhet të mbetet jokomerciale.
