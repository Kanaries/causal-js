"""Run one gCastle PyTorch estimator in the isolated discovery subprocess."""

import os
import random
from importlib.metadata import version


def fit(request):
    # Select the backend before importing castle.algorithms. The process handles
    # one request, so gCastle's global PyTorch dtype/device changes are isolated.
    os.environ["CASTLE_BACKEND"] = "pytorch"
    import numpy as np
    import torch
    from castle.algorithms import DAG_GNN, GraNDAG, NotearsNonlinear

    algorithm = request["algorithm"]
    data = np.asarray(request["rows"], dtype=np.float64)
    seed = request["seed"]
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)

    if request["device"] == "cuda" and not torch.cuda.is_available():
        raise ValueError("CUDA was requested but PyTorch cannot access a CUDA device.")
    options = {
        "device_type": {"cpu": "cpu", "cuda": "gpu"}[request["device"]],
        # Use the process's existing CUDA_VISIBLE_DEVICES selection.
        "device_ids": None,
    }
    if algorithm == "notears-mlp":
        if "iterations" in request:
            options["max_iter"] = request["iterations"]
        if "threshold" in request:
            options["w_threshold"] = request["threshold"]
        model = NotearsNonlinear(model_type="mlp", **options)
    elif algorithm == "gran-dag":
        if "iterations" in request:
            options["iterations"] = request["iterations"]
        # gCastle samples without replacement from its 80% training split.
        batch_size = min(64, int(0.8 * len(data)))
        model = GraNDAG(input_dim=data.shape[1], batch_size=batch_size,
                        random_seed=seed, **options)
    elif algorithm == "dag-gnn":
        if "iterations" in request:
            options["epochs"] = request["iterations"]
        if "outerIterations" in request:
            options["k_max_iter"] = request["outerIterations"]
        if "threshold" in request:
            options["graph_threshold"] = request["threshold"]
        model = DAG_GNN(seed=seed, **options)
    else:
        raise ValueError(f"Unsupported gCastle algorithm: {algorithm}")

    model.learn(data)
    adjacency = np.asarray(model.causal_matrix)
    if adjacency.shape != (data.shape[1], data.shape[1]) or not np.isin(adjacency, [0, 1]).all():
        raise ValueError(f"{algorithm} returned an invalid binary adjacency matrix.")
    result = {"adjacency": adjacency.astype(int).tolist(), "version": version("gcastle")}
    if algorithm == "notears-mlp":
        # First-layer group norms are connection strengths in input-column order.
        weights = np.asarray(model.weight_causal_matrix)
        if weights.shape != adjacency.shape or not np.isfinite(weights).all():
            raise ValueError("NOTEARS-MLP returned nonfinite or malformed connection strengths.")
        result["weights"] = weights.tolist()
    return result
