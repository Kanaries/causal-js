"""Compare the optional CDT bridge against the public CDT 0.6.0 CPU estimators.

Run with the neural backend's Python interpreter from a source checkout:
python tests/python/neural-cdt-parity.py
"""

import importlib.util
import random
import unittest
from pathlib import Path

import networkx as nx
import numpy as np
import pandas as pd
import torch

RUNNER = Path(__file__).resolve().parents[2] / "packages/node/src/neural/cdt_runner.py"
spec = importlib.util.spec_from_file_location("causal_js_cdt", RUNNER)
backend = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backend)

from cdt import SETTINGS
from cdt.causality.graph import CGNN, SAM


class CdtParityTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        torch.set_num_threads(1)
        rng = np.random.default_rng(803)
        x, isolated, noise = rng.normal(size=(3, 48))
        cls.data = pd.DataFrame(np.column_stack([x, isolated, np.sin(x) + 0.15 * noise]))
        cls.options = dict(nruns=2, train_epochs=3, test_epochs=3, njobs=1, gpus=0, verbose=False)
        cls.request = dict(rows=cls.data.values.tolist(), device="cpu", seed=37, runs=2, iterations=3)
        SETTINGS.default_device = "cpu"

    def reset_reference_seed(self):
        random.seed(37)
        np.random.seed(37)
        torch.manual_seed(37)

    def test_cgnn_skeleton_and_confidence_match(self):
        skeleton = [[0, 0, 1], [0, 0, 0], [1, 0, 0]]
        self.reset_reference_seed()
        graph = CGNN(**self.options).predict(self.data, nx.from_numpy_array(np.array(skeleton)))
        fit = backend.fit(dict(algorithm="cgnn", skeleton=skeleton, **self.request))
        np.testing.assert_equal(fit["adjacency"], nx.to_numpy_array(graph, nodelist=list(self.data.columns), weight=None))
        np.testing.assert_allclose(fit["weights"], nx.to_numpy_array(graph, nodelist=list(self.data.columns)), rtol=1e-6)
        self.assertTrue(nx.is_directed_acyclic_graph(graph))

    def test_sam_mean_scores_and_strict_threshold_match(self):
        self.reset_reference_seed()
        graph = SAM(**self.options).predict(self.data)
        reference = nx.to_numpy_array(graph, nodelist=list(self.data.columns))
        # Reuse an actual learned score to exercise equality at the cutoff.
        threshold = float(reference[0, 1])
        fit = backend.fit(dict(algorithm="sam", threshold=threshold, **self.request))
        np.testing.assert_allclose(fit["weights"], reference, rtol=1e-6)
        np.testing.assert_equal(fit["adjacency"], reference > threshold)
        self.assertEqual(fit["adjacency"][0][1], 0)


if __name__ == "__main__":
    unittest.main()
