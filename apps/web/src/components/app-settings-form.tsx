import type { AiModel, AppSettings } from "@quizzie/contract";
import { useEffect, useState } from "react";
import { SearchableSelect } from "@/components/searchable-select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { MODEL_PRICE_NOTE, modelOptions } from "@/lib/ai-models";
import { errorText, getAppSettings, getQuizMaking, listAiModels, saveAppSettings } from "@/lib/api";

type Loaded = { settings: AppSettings; models: AiModel[] | null };

export function AppSettingsForm() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [model, setModel] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "saved" | "error"; text: string } | null>(null);

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const [settings, making] = await Promise.all([getAppSettings(), getQuizMaking()]);
        const models = making.available ? await listAiModels() : null;
        if (!current) return;
        setLoaded({ settings, models });
        setModel(settings.extractionModel);
      } catch (caught) {
        if (current) setLoadError(errorText(caught));
      }
    })();
    return () => {
      current = false;
    };
  }, []);

  async function save() {
    setPending(true);
    setMessage(null);
    try {
      const settings = await saveAppSettings({ extractionModel: model });
      setLoaded((current) => current && { ...current, settings });
      setMessage({ kind: "saved", text: "Saved." });
    } catch (caught) {
      setMessage({ kind: "error", text: errorText(caught) });
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Making quizzes</CardTitle>
        <CardDescription>
          For the whole app. Only you, as the app owner, see this. Parents' uploads use this model.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {loadError && (
          <p role="alert" className="text-sm text-destructive">
            {loadError}
          </p>
        )}
        {!loaded && !loadError && <p className="text-sm text-muted-foreground">Loading…</p>}
        {loaded && !loaded.models && (
          <p className="text-sm text-muted-foreground">
            AI isn't set up on the server. Set AI_PROVIDER and the provider's key in apps/api/.env, then restart it.
          </p>
        )}
        {loaded?.models && (
          <>
            <div className="flex flex-col gap-2">
              <Label htmlFor="extraction-model">Default model</Label>
              <div className="w-full sm:w-[28rem]">
                <SearchableSelect
                  id="extraction-model"
                  options={modelOptions(loaded.models, model)}
                  value={model}
                  onChange={(value) => {
                    setModel(value);
                    setMessage(null);
                  }}
                  placeholder="Search models, e.g. claude or gemini"
                />
              </div>
              <p className="text-sm text-muted-foreground">{MODEL_PRICE_NOTE}</p>
            </div>
            <div className="flex items-center gap-3">
              <Button onClick={() => void save()} disabled={pending || model === loaded.settings.extractionModel}>
                {pending ? "Saving…" : "Save"}
              </Button>
              {message && (
                <p
                  role={message.kind === "error" ? "alert" : "status"}
                  className={message.kind === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
                >
                  {message.text}
                </p>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
