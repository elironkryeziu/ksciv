# Lens summary

Written by `pipeline/s10_lenses.py`. For hex lenses, 'missing / blank' counts hexes with no value: either a missing input, or nothing to show (no plant, mine, road, protected area or heritage site).

| lens          | level   |    n |      min |         max |   missing / blank |   low coverage |
|:--------------|:--------|-----:|---------:|------------:|------------------:|---------------:|
| population    | hex     | 5585 |   0      |  19395.5    |                 0 |                |
| gold          | hex     | 5585 |   0      | 101918      |                 0 |                |
| nightlights   | hex     | 5585 |   0      |     63      |                 0 |                |
| education     | muni    |   38 |   0.0754 |      0.3608 |                 0 |              4 |
| age           | muni    |   38 |   0.0644 |      0.2342 |                 0 |              4 |
| youth         | muni    |   38 |   0.1107 |      0.2591 |                 0 |              4 |
| energy        | hex     | 5585 |   0.1    |    528      |              5567 |                |
| mining        | hex     | 5585 |   0      |    127.5    |              5286 |                |
| transport     | hex     | 5585 |   0.02   |     29.37   |              4777 |                |
| protected     | hex     | 5585 |   0.001  |      1      |              4744 |                |
| heritage      | hex     | 5585 |   1      |     52      |              5309 |                |
| temperature   | hex     | 5585 |  -0.1    |     13.7    |                 0 |                |
| precipitation | hex     | 5585 | 541      |   2666      |                 0 |                |
| flood         | hex     | 5585 |   0      |      1      |                 0 |                |
| seismic       | hex     | 5585 |   0.14   |      0.358  |                 0 |                |
| ethnicity     | muni    |   38 |   0      |      0.9991 |                 0 |              4 |
| coverage      | hex     | 5585 |   0      |      2      |                 0 |            515 |
