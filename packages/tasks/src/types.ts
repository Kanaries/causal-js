import type {
  AgentMethodMetadata,
  AgentResult,
  ConditionalIndependenceTest,
  EdgeDescriptor,
  GraphKind,
  GraphShape,
  GraphValidationIssue,
  NumericMatrix
} from "@causal-js/core";
import type {
  CamuvOptions,
  CdnodOptions,
  GiesOptions,
  NotearsOptions,
  DirectLingamOptions,
  ExactSearchOptions,
  FciOptions,
  GesOptions,
  GinOptions,
  GraspOptions,
  MvpcOptions,
  PcOptions,
  RcdOptions
} from "@causal-js/discovery";
import type { IdFailureWitness, IdTraceStep } from "./id";

export type DiscoveryAlgorithmId =
  | "pc"
  | "mvpc"
  | "fci"
  | "ges"
  | "cdnod"
  | "exact-search"
  | "grasp"
  | "gin"
  | "cam-uv"
  | "rcd"
  | "gies"
  | "notears"
  | "direct-lingam";

export type DiscoveryOptionsByAlgorithm = {
  pc: PcOptions;
  mvpc: MvpcOptions;
  fci: FciOptions;
  ges: GesOptions;
  cdnod: CdnodOptions;
  "exact-search": ExactSearchOptions;
  grasp: GraspOptions;
  gin: GinOptions;
  "cam-uv": CamuvOptions;
  rcd: RcdOptions;
  gies: GiesOptions;
  notears: NotearsOptions;
  "direct-lingam": DirectLingamOptions;
};

export type DiscoveryOptions = DiscoveryOptionsByAlgorithm[keyof DiscoveryOptionsByAlgorithm];

export type DiscoverGraphInput =
  {
    [Algorithm in DiscoveryAlgorithmId]: {
      algorithm: Algorithm;
      options: DiscoveryOptionsByAlgorithm[Algorithm];
      graphPreference?: DiscoveryGraphPreference;
    };
  }[DiscoveryAlgorithmId];

export type DiscoveryGraphPreference = "graph" | "cpdag" | "dag";

export interface TaskResultBase {
  /** Additive, JSON-safe guidance, diagnostics, evidence and execution provenance. */
  agent: AgentResult;
  task:
    | "discoverGraph"
    | "findAdjustmentSets"
    | "isAdjustmentSet"
    | "identifyEffect"
    | "falsifyGraph"
    | "stabilityAnalysis";
  graphKind: GraphKind;
  assumptions: string[];
  limitations: string[];
  caveats: string[];
}

export interface GraphSummary {
  nodeCount: number;
  edgeCount: number;
  directedEdgeCount: number;
  undirectedEdgeCount: number;
  bidirectedEdgeCount: number;
  partiallyOrientedEdgeCount: number;
  partiallyUndirectedEdgeCount: number;
  nondirectedEdgeCount: number;
}

export interface DiscoverGraphResult extends TaskResultBase {
  task: "discoverGraph";
  algorithm: DiscoveryAlgorithmId;
  graph: GraphShape;
  primaryGraphField: "graph" | "cpdag" | "dag";
  artifacts: Partial<Record<"graph" | "cpdag" | "dag", GraphShape>>;
  summary: GraphSummary;
}

export interface AdjustmentSetCandidate {
  variables: string[];
  valid: boolean;
  minimal: boolean;
  blocksBackdoorPaths: boolean;
  blockedInBackdoorGraph: boolean;
  forbiddenDescendants: string[];
  witness: {
    conditioningSet: string[];
    forbiddenNodeIds: string[];
  };
}

export interface FindAdjustmentSetsOptions {
  graph: GraphShape;
  treatment: string;
  outcome: string;
  maxResults?: number;
  maxSetSize?: number;
}

export interface FindAdjustmentSetsResult extends TaskResultBase {
  task: "findAdjustmentSets";
  graph: GraphShape;
  treatment: string;
  outcome: string;
  graphType: GraphKind;
  candidateSets: AdjustmentSetCandidate[];
  canonicalSet: string[] | null;
  validAdjustmentSetCount: number;
  minimalAdjustmentSetCount: number;
}

export interface IsAdjustmentSetOptions {
  graph: GraphShape;
  treatment: string;
  outcome: string;
  adjustmentSet: readonly string[];
}

export interface IsAdjustmentSetResult extends TaskResultBase {
  task: "isAdjustmentSet";
  graph: GraphShape;
  treatment: string;
  outcome: string;
  adjustmentSet: string[];
  valid: boolean;
  candidate: AdjustmentSetCandidate;
}

export type IdentificationMethod = "backdoor" | "frontdoor" | "zero-effect" | "id" | "non-identifiable";

export type IdentificationEstimandFactorKind =
  | "zero"
  | "outcome-regression"
  | "covariate-distribution"
  | "mediator-distribution"
  | "treatment-distribution"
  | "identified-kernel";

export interface IdentificationEstimandFactor {
  kind: IdentificationEstimandFactorKind;
  expression: string;
  variables: string[];
  conditionedOn: string[];
}

export type IdentificationExpressionNode =
  | {
      type: "constant";
      value: string;
    }
  | {
      type: "probability";
      variables: string[];
      conditionedOn: string[];
    }
  | {
      type: "product";
      factors: IdentificationExpressionNode[];
    }
  | {
      type: "sum";
      /** Variable identifiers, bound only inside this expression subtree. */
      variables: string[];
      expression: IdentificationExpressionNode;
    }
  | {
      type: "quotient";
      /** A kernel ratio on the support of its observational denominator. */
      numerator: IdentificationExpressionNode;
      denominator: IdentificationExpressionNode;
    };

export interface IdentificationEstimandSpec {
  strategy: Exclude<IdentificationMethod, "non-identifiable">;
  query: string;
  summary: string;
  expression: string | null;
  expressionTree: IdentificationExpressionNode;
  summationVariables: string[];
  factors: IdentificationEstimandFactor[];
}

export type IdentificationBackendId = "dag-first-mvp" | "dag-backdoor-only" | "id";
export type IdentificationBackendPreference = "auto" | IdentificationBackendId;
export type IdentificationBackendStatus = "available";
export type IdentificationQueryShape = "singleton-treatment-singleton-outcome";

export interface IdentificationBackendDescriptor {
  agent: AgentMethodMetadata;
  id: IdentificationBackendId;
  label: string;
  status: IdentificationBackendStatus;
  graphKinds: GraphKind[];
  supportedMethods: Exclude<IdentificationMethod, "non-identifiable">[];
  queryShape: IdentificationQueryShape;
  /** True if this backend is selected by auto for at least one graph kind. */
  defaultForAuto: boolean;
  defaultForGraphKinds: GraphKind[];
  summary: string;
  limitations: string[];
}

export type IdentificationDiagnosticStrategy =
  | "zero-effect"
  | "backdoor"
  | "frontdoor"
  | "id"
  | "scope";

export type IdentificationDiagnosticStatus =
  | "identified"
  | "not-identified"
  | "not-applicable";

export interface IdentificationDiagnostic {
  strategy: IdentificationDiagnosticStrategy;
  status: IdentificationDiagnosticStatus;
  summary: string;
  details: string[];
  witness: IdentificationWitness;
}

export interface IdentificationWitness {
  adjustmentSet?: string[];
  mediators?: string[];
  /** Complete ID recursion; a failure contains the step-5 subproblem, not a pruned C-forest. */
  id?: {
    trace: IdTraceStep[];
    topologicalOrder: string[];
    failure?: IdFailureWitness;
  };
}

export interface IdentificationBackendContext {
  graph: GraphShape;
  treatment: string;
  outcome: string;
  maxAdjustmentSets?: number;
}

export interface IdentificationBackendEvaluation {
  identified: boolean;
  method?: Exclude<IdentificationMethod, "non-identifiable">;
  estimandSpec?: IdentificationEstimandSpec;
  witness?: IdentificationWitness;
  diagnostic: IdentificationDiagnostic;
}

export interface IdentificationBackendRun {
  backend: IdentificationBackendId;
  evaluation: IdentificationBackendEvaluation;
  diagnostics: IdentificationDiagnostic[];
}

export interface IdentifyEffectOptions {
  graph: GraphShape;
  treatment: string;
  outcome: string;
  maxAdjustmentSets?: number;
  backend?: IdentificationBackendPreference;
}

export interface IdentifyEffectResult extends TaskResultBase {
  task: "identifyEffect";
  graph: GraphShape;
  treatment: string;
  outcome: string;
  backend: IdentificationBackendId;
  identifiable: boolean;
  method: IdentificationMethod;
  estimand: string | null;
  estimandSpec: IdentificationEstimandSpec | null;
  witness: IdentificationWitness;
  diagnostics: IdentificationDiagnostic[];
  nextAction: string;
}

export interface ImpliedConditionalIndependence {
  x: string;
  y: string;
  conditioningSet: string[];
}

export interface TestedImplication extends ImpliedConditionalIndependence {
  status: "passed" | "failed" | "inconclusive";
  pValue: number | null;
  /**
   * Benjamini-Hochberg adjusted p-value when multipleTestingCorrection is
   * "benjamini-hochberg"; null when no correction is applied or the
   * implication is inconclusive.
   */
  adjustedPValue: number | null;
  alpha: number | null;
  reason?: string;
}

export type FalsifyMultipleTestingCorrection = "none" | "benjamini-hochberg";

export interface FalsifyGraphOptions {
  graph: GraphShape;
  data?: NumericMatrix;
  ciTest?: ConditionalIndependenceTest;
  alpha?: number;
  observedNodeOrder?: readonly string[];
  /**
   * Multiple-testing control across the tested implications. "none" (default)
   * compares raw p-values to alpha; "benjamini-hochberg" controls FDR at
   * alpha via step-up adjusted p-values.
   */
  multipleTestingCorrection?: FalsifyMultipleTestingCorrection;
}

export interface FalsifyGraphResult extends TaskResultBase {
  task: "falsifyGraph";
  graph: GraphShape;
  graphValidity: {
    valid: boolean;
    dagSupported: boolean;
    issues: GraphValidationIssue[];
  };
  impliedConditionalIndependences: ImpliedConditionalIndependence[];
  testedImplications: TestedImplication[];
  failedImplications: TestedImplication[];
  inconclusiveImplications: TestedImplication[];
  overallSummary: {
    testedCount: number;
    passedCount: number;
    failedCount: number;
    inconclusiveCount: number;
    falsified: boolean | null;
  };
}

export interface StabilityAnalysisOptions {
  discovery: DiscoverGraphInput;
  bootstrapSamples?: number;
  sampleFraction?: number;
  replace?: boolean;
  seed?: number;
  consensusThreshold?: number;
  createDiscoveryOptions?: (
    data: NumericMatrix,
    context: {
      iteration: number;
      sampledRowIndices: number[];
    }
  ) => DiscoveryOptions;
}

export interface EdgeFrequencySummary {
  node1: string;
  node2: string;
  adjacencyFrequency: number;
  absenceFrequency: number;
}

export interface OrientationFrequency {
  endpoint1: EdgeDescriptor["endpoint1"];
  endpoint2: EdgeDescriptor["endpoint2"];
  frequency: number;
}

export interface OrientationStabilitySummary {
  node1: string;
  node2: string;
  presentFrequency: number;
  dominantOrientation:
    | {
        endpoint1: EdgeDescriptor["endpoint1"];
        endpoint2: EdgeDescriptor["endpoint2"];
      }
    | null;
  dominantOrientationFrequency: number;
  orientations: OrientationFrequency[];
}

export interface StabilityAnalysisResult extends TaskResultBase {
  task: "stabilityAnalysis";
  algorithm: DiscoveryAlgorithmId;
  primaryGraphField: "graph" | "cpdag" | "dag";
  graphKind: GraphKind;
  bootstrapConfig: {
    bootstrapSamples: number;
    sampleFraction: number;
    replace: boolean;
    seed: number;
    consensusThreshold: number;
  };
  runSummaries: Array<{
    iteration: number;
    sampleSize: number;
    edgeCount: number;
    graphKind: GraphKind;
  }>;
  edgeFrequency: EdgeFrequencySummary[];
  orientationStability: OrientationStabilitySummary[];
  consensusGraph: GraphShape | null;
}
