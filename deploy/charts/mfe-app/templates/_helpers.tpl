{{- define "mfe-app.zone" -}}
{{- required "values: zone is required (shell, blog, ...)" .Values.zone -}}
{{- end -}}

{{- define "mfe-app.selectorLabels" -}}
app.kubernetes.io/name: {{ include "mfe-app.zone" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "mfe-app.labels" -}}
{{ include "mfe-app.selectorLabels" . }}
app.kubernetes.io/part-of: mfe-lite
app.kubernetes.io/version: {{ .Values.image.tag | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version }}
{{- end -}}
