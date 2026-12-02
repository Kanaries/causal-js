"""Read an ordered numeric matrix as JSON on stdin and emit Tigramite reference evidence."""
import importlib.metadata
import json
import sys

import numpy as np
from tigramite import data_processing as pp
from tigramite.independence_tests.parcorr import ParCorr
from tigramite.pcmci import PCMCI

data = np.asarray(json.load(sys.stdin), dtype=float)
model = PCMCI(dataframe=pp.DataFrame(data), cond_ind_test=ParCorr(significance="analytic"))
result = model.run_pcmciplus(tau_min=0, tau_max=2, pc_alpha=.01, max_combinations=1,
                             contemp_collider_rule="majority", conflict_resolution=True,
                             reset_lagged_links=False)
edges = []
for i, j, lag in zip(*np.where(result["graph"] != "")):
    mark = result["graph"][i, j, lag]
    if mark == "<--" or (mark != "-->" and i > j):
        continue
    edges.append([int(i), int(j), int(lag), str(mark),
                  float(result["val_matrix"][i, j, lag]), float(result["p_matrix"][i, j, lag])])
print(json.dumps({"version": importlib.metadata.version("tigramite"),
                  "parents": [[[int(i), -int(lag)] for i, lag in model.all_lagged_parents[j]]
                              for j in range(data.shape[1])], "edges": edges}, indent=2))
