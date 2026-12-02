"""Single-process PyTorch training with Causal Discovery Toolbox 0.6.0."""

import ast
import os
import random
from importlib.metadata import version

import networkx as nx
import numpy as np
import pandas as pd
import torch

# CDT parses CUDA_VISIBLE_DEVICES as a Python literal during import. Empty
# strings and GPU UUIDs are valid CUDA masks but cannot be parsed by CDT.
# Only suppress its automatic detection while importing. Training uses the
# original mask and an explicit torch device in the same process.
visible_devices = os.environ.get("CUDA_VISIBLE_DEVICES")
if visible_devices is not None:
    try:
        ast.literal_eval(visible_devices)
    except (SyntaxError, ValueError):
        os.environ["CUDA_VISIBLE_DEVICES"] = "[]"
try:
    from cdt import SETTINGS
    from cdt.causality.graph import CGNN, SAM
    from cdt.causality.graph.SAM import run_SAM
finally:
    if visible_devices is not None:
        os.environ["CUDA_VISIBLE_DEVICES"] = visible_devices


def _sam_scores(data, model, device):
    # Use CDT's actual single-run trainer. Its public GPU dispatcher creates
    # child processes even with njobs=1, outside our seeded training process.
    # Read all training defaults from the same SAM estimator as SAM.predict.
    scores = []
    for run in range(model.nruns):
        sample = run_SAM(
            data,
            device=device,
            idx=run,
            train=model.train,
            test=model.test,
            batch_size=model.batch_size,
            lr_gen=model.lr,
            lr_disc=model.dlr,
            is_mixed=model.mixed_data,
            lambda1=model.lambda1,
            lambda2=model.lambda2,
            nh=model.nh,
            dnh=model.dnh,
            dagstart=model.dagstart,
            dagloss=model.dagloss,
            dagpenalization=model.dagpenalization,
            dagpenalization_increase=model.dagpenalization_increase,
            losstype=model.losstype,
            functionalComplexity=model.functionalComplexity,
            sampletype=model.sampletype,
            linear=model.linear,
            numberHiddenLayersD=model.numberHiddenLayersD,
            numberHiddenLayersG=model.numberHiddenLayersG,
            verbose=False,
        )
        if not np.isfinite(sample).all():
            raise ValueError(f"SAM produced nonfinite edge scores in run {run + 1}.")
        scores.append(sample)
    return sum(scores) / len(scores)


def fit(request):
    """Return CDT edge scores and the selected directed edges in column order."""
    algorithm = request["algorithm"]
    device = request["device"]
    if device not in ("cpu", "cuda", "mps"):
        raise ValueError(f"Unknown CDT device: {device}")
    if device == "cuda" and not torch.cuda.is_available():
        raise RuntimeError("CUDA requested for CDT but unavailable in this PyTorch installation.")
    random.seed(request["seed"])
    np.random.seed(request["seed"])
    torch.manual_seed(request["seed"])

    data = pd.DataFrame(request["rows"], dtype=np.float64)
    options = {"njobs": 1, "gpus": 0, "verbose": False}
    if "runs" in request:
        options["nruns"] = request["runs"]
    if "iterations" in request:
        options.update(train_epochs=request["iterations"], test_epochs=request["iterations"])

    if algorithm == "cgnn":
        skeleton = nx.from_numpy_array(np.asarray(request["skeleton"], dtype=int))
        # With gpus=0 CDT runs each repetition serially on default_device.
        # Both its pairwise initializer and graph search honor this setting.
        previous_device = SETTINGS.default_device
        try:
            SETTINGS.default_device = device
            graph = CGNN(**options).predict(data, skeleton)
        finally:
            SETTINGS.default_device = previous_device
        scores = nx.to_numpy_array(graph, nodelist=list(data.columns), weight="weight")
        adjacency = nx.to_numpy_array(graph, nodelist=list(data.columns), weight=None, dtype=int)
    elif algorithm == "sam":
        scores = _sam_scores(data, SAM(**options), device)
        adjacency = (scores > request.get("threshold", 0.5)).astype(int)
    else:
        raise ValueError(f"Unsupported CDT algorithm: {algorithm}")

    if not np.isfinite(scores).all():
        raise ValueError(f"{algorithm} returned nonfinite edge scores.")
    return {"adjacency": adjacency.tolist(), "weights": scores.tolist(), "version": version("cdt")}
