"""Optional CPU parity tests. Run with the gCastle backend's Python interpreter."""

import os
import sys
import unittest
from importlib.metadata import version
from pathlib import Path

os.environ["CASTLE_BACKEND"] = "pytorch"
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "packages/node/src/neural"))

import numpy as np
import torch
from castle.algorithms import DAG_GNN, GraNDAG, NotearsNonlinear

from gcastle import fit


class GCastleParityTests(unittest.TestCase):
    def test_native_output_and_seed(self):
        rng = np.random.default_rng(8421)
        x, z, noise = rng.normal(size=(3, 64))
        data = np.column_stack([z, np.sin(x) + z + 0.2 * noise, x])
        cases = [
            ("notears-mlp", {"iterations": 3, "threshold": 0.2},
             NotearsNonlinear, {"model_type": "mlp", "max_iter": 3, "w_threshold": 0.2}),
            ("gran-dag", {"iterations": 8},
             GraNDAG, {"input_dim": 3, "iterations": 8, "batch_size": 51, "random_seed": 37}),
            ("dag-gnn", {"iterations": 5, "outerIterations": 2, "threshold": 0.02},
             DAG_GNN, {"epochs": 5, "k_max_iter": 2, "graph_threshold": 0.02, "seed": 37}),
        ]
        for name, options, upstream, upstream_options in cases:
            with self.subTest(algorithm=name):
                np.random.seed(37)
                torch.manual_seed(37)
                reference = upstream(device_type="cpu", device_ids=None, **upstream_options)
                reference.learn(data)
                result = fit({"algorithm": name, "seed": 37, "device": "cpu",
                              "rows": data.tolist(), **options})
                self.assertEqual(result["version"], version("gcastle"))
                np.testing.assert_array_equal(result["adjacency"], reference.causal_matrix)
                if name == "notears-mlp":
                    np.testing.assert_allclose(result["weights"], reference.weight_causal_matrix)
                    np.testing.assert_array_equal(
                        np.asarray(result["weights"]) > options["threshold"], result["adjacency"])


if __name__ == "__main__":
    unittest.main()
