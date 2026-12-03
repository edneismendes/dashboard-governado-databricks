# A governed dashboard on Databricks

A post with interactive widgets on publishing a dashboard as a Databricks App that reads from Unity Catalog with row-level (RLS) and column-level (CLS) security for the viewer, a cost calculator against Power BI, and a guide to moving a Power BI report to code.

**Live demo:** [https://edneimendes.com.br/blog/dashboard-databricks-uc/](https://edneimendes.com.br/blog/dashboard-databricks-uc/)

## Contents

| Path | What it is |
| --- | --- |
| `blog/dashboard-databricks-uc/` | The post (Portuguese and English) and its D3 widgets (`dashboard.js`) |
| `articles/` | Versions of the text for Medium and LinkedIn (Portuguese) |
| `public/data/` | São Paulo Sinan notifications and the municipality → division table used by the widgets |

## Quick start

```bash
npm install
npm run dev     # open http://localhost:5173/blog/dashboard-databricks-uc/
```

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first; every change reaches `master` through a pull request reviewed by the maintainer. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md) and report vulnerabilities as described in [SECURITY.md](SECURITY.md).

More detail lives in the [wiki](https://github.com/edneismendes/dashboard-governado-databricks/wiki).

## License

[MIT](LICENSE) © Ednei Mendes · [edneimendes.com.br](https://edneimendes.com.br)
