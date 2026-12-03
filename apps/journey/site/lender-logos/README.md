# Lender logos

These are the logos the journey shows on lender cards (Anika Live, Final summary, Your matches) and in the Assessment console lender panel. The app finds them through `assets/LenderLogoRegistry.js`, which matches a lender by its id first and then by name.

Last checked 19 November 2026: all 28 files load and display, and every lender in the recommendation catalogue (`assets/anika-recommendation/catalog.mjs`) has one.

| Lender | Lender id | File |
|---|---|---|
| Alex.Bank | `alex_bank` | `alex_bank-display.svg` |
| Angle Finance | `angle_finance` | `angle_finance.svg` |
| Azora | `azora` | `azora.svg` |
| Banjo | `banjo` | `banjo.svg` |
| Bank of Queensland (BOQ Finance) | `boq` | `boq-display.svg` |
| Branded Financial Services | `branded_financial` | `branded_financial.svg` |
| Capital Finance | `capital_finance` | `capital_finance.svg` |
| CarStart (Credit Corp) | `carstart` | `carstart.svg` |
| Dynamoney | `dynamoney` | `dynamoney-display.svg` |
| Finance One | `finance_one` | `finance_one.svg` |
| Firstmac | `firstmac` | `firstmac.svg` |
| flexicommercial | `flexicommercial` | `flexicommercial.svg` |
| Latitude Financial Services | `latitude` | `latitude.svg` |
| Liberty | `liberty` | `liberty.svg` |
| Metro Finance | `metro_finance` | `metro_finance.svg` |
| Money3 | `money3` | `money3.svg` |
| MONEYME | `moneyme` | `moneyme.svg` |
| MoneyPlace | `moneyplace` | `moneyplace.svg` |
| NOW Finance | `now_finance` | `now_finance.svg` |
| Pepper Money | `pepper` | `pepper-display.svg` |
| Plenti | `plenti` | `plenti.svg` |
| RACV Finance | `racv` | `racv.svg` |
| Rapid Loans | `rapid_loans` | `rapid_loans.svg` |
| Resimac Asset Finance (RAF) | `resimac_asset_finance` | `resimac_asset_finance.svg` |
| ScotPac | `scotpac` | `scotpac-display.svg` |
| SocietyOne | `societyone` | `societyone.svg` |
| Westpac | `westpac` | `westpac-display.svg` |
| Wisr | `wisr` | `wisr.svg` |

`*-display.svg` files wrap a supplied raster logo (the matching `.png` or `.webp` in this folder is its source). The other SVGs are vector logos taken from each lender's broker documents; the registry records the source document for each.

## Missing

- **Prospa** (`prospa`, business unsecured programs in `assets/ProspaPolicyReview.js`) has no logo yet. Its rows show the lender name without an image. To add it, save the logo here as `prospa.svg` (or `.png`) and add an entry to `lenderLogos` in `assets/LenderLogoRegistry.js`:

  ```js
  lenderLogos.prospa={"id": "prospa", "name": "Prospa", "url": "./lender-logos/prospa.svg", "source": "<where it came from>"};
  ```

## Replacing or adding a logo

1. Use the lender's official file from its broker marketing kit or brand portal, and only as its brand guidelines allow. SVG is preferred; otherwise a transparent PNG at least 300 px wide.
2. Keep the existing file name to replace a logo; nothing else needs to change. For a new lender, add an entry to `lenderLogos` with the lender's id from the catalogue.
3. Crop to the logo with only a small margin. Logos are shown inside a 142 × 66 box with `object-fit: contain`, so empty space around the artwork makes the logo look small.
4. Paths are relative (`./lender-logos/...`) so the build also works when it's hosted under a sub-path.

The Python demo engine (`pyodide/lumio-python.zip`, `LENDER_META` in `engine/lender_metrix/adapter.py`) still names older `.png` files for eight lenders. The browser ignores those because the registry above takes priority.
