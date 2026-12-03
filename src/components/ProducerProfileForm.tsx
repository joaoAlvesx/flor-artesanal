import { useState, type FormEvent } from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { fetchProducerById, updateProducerProfile, type Producer, type ProfileChanges } from "@/lib/producers";
import { cleanupCatalogImages, uploadProducerImage, validateImageFile } from "@/lib/storage";

// Dados públicos do produtor (nome, local, história, foto). Usado pelo produtor na própria loja
// e pelo super admin para corrigir o cadastro de qualquer produtor. O slug (URL) não muda ao renomear.
export default function ProducerProfileForm({ producer, idPrefix, submitLabel, onSaved }: {
  producer: Producer;
  idPrefix: string;
  submitLabel: string;
  onSaved: (updated: Producer) => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState(producer);
  // Valores como estavam no banco ao abrir: base para enviar só o que mudou
  const [saved, setSaved] = useState(producer);
  const [image, setImage] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!form.name.trim()) {
      toast({ title: "Informe o nome do produtor", variant: "destructive" });
      return;
    }
    const previousImage = saved.image || undefined;
    let uploadedImage: string | null = null;
    setSaving(true);
    try {
      const name = form.name.trim();
      const changes: ProfileChanges = {};
      if (name !== saved.name) changes.name = name;
      if ((form.location || "") !== (saved.location || "")) changes.location = form.location || "";
      if ((form.bio || "") !== (saved.bio || "")) changes.bio = form.bio || "";
      try {
        uploadedImage = image ? await uploadProducerImage(image, form.id) : null;
      } catch (error) {
        toast({ title: "Não foi possível enviar a foto", description: error instanceof Error ? error.message : undefined, variant: "destructive" });
        return;
      }
      if (uploadedImage) changes.image = uploadedImage;

      const result = await updateProducerProfile(form.id, changes, previousImage);
      if (result === "conflict") {
        if (uploadedImage) await cleanupCatalogImages([uploadedImage], { producerId: form.id });
        // Recarrega a versão do banco como nova base e mantém o rascunho (texto e foto escolhida): basta salvar de novo
        const current = await fetchProducerById(form.id).catch(() => undefined);
        if (current) {
          // Parte da versão atual e reaplica só os campos que este usuário editou: não desfaz alterações alheias
          const edited = (field: "name" | "location" | "bio") => (form[field] || "") !== (saved[field] || "");
          setSaved(current);
          setForm({
            ...current,
            name: edited("name") ? form.name : current.name,
            location: edited("location") ? form.location : current.location,
            bio: edited("bio") ? form.bio : current.bio,
          });
        }
        toast({
          title: "Não foi possível salvar agora",
          description: current
            ? "O cadastro mudou enquanto você editava. Carregamos a versão atual e mantivemos suas alterações: confira e salve de novo."
            : "O cadastro pode ter sido alterado ou excluído, ou você não tem mais acesso. Atualize a página.",
          variant: "destructive",
        });
        return;
      }
      if (result !== "ok") {
        if (uploadedImage) await cleanupCatalogImages([uploadedImage], { producerId: form.id });
        toast({
          title: "Não foi possível salvar os dados do produtor",
          description: result === "invalid-image" ? "Envie a imagem pelo painel. Links externos não são aceitos." : "Tente novamente.",
          variant: "destructive",
        });
        return;
      }
      // A foto antiga só é apagada depois que o banco confirmou a troca, e só se for da pasta deste produtor
      if (uploadedImage && previousImage) await cleanupCatalogImages([previousImage], { producerId: form.id });
      const updated: Producer = { ...form, name, image: uploadedImage ?? saved.image };
      setSaved(updated);
      setForm(updated);
      setImage(null);
      toast({ title: "Dados do produtor salvos" });
      onSaved(updated);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Campos travados durante o envio: a recuperação de conflito parte do rascunho enviado */}
      <fieldset disabled={saving} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-name`}>Nome da propriedade / loja *</Label>
        <Input id={`${idPrefix}-name`} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-location`}>Localização</Label>
        <Input id={`${idPrefix}-location`} value={form.location || ""} onChange={(e) => setForm({ ...form, location: e.target.value })} />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-bio`}>História / biografia</Label>
        <Textarea id={`${idPrefix}-bio`} value={form.bio || ""} onChange={(e) => setForm({ ...form, bio: e.target.value })} rows={4} />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-image`}>Foto do produtor ou da propriedade</Label>
        <Input
          id={`${idPrefix}-image`}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            if (!file) return;
            try {
              validateImageFile(file);
              setImage(file);
            } catch (error) {
              e.target.value = "";
              setImage(null);
              toast({ title: "Imagem inválida", description: error instanceof Error ? error.message : undefined, variant: "destructive" });
            }
          }}
        />
        {image && <p className="text-xs text-muted-foreground">Nova foto: {image.name}</p>}
        {form.image && <img src={form.image} alt="Foto atual" className="h-24 w-24 rounded-md object-cover" />}
      </div>
      </fieldset>
      <Button type="submit" size="lg" className="w-full" disabled={saving}>
        {saving && <LoaderCircle className="animate-spin" aria-hidden="true" />}
        {saving ? "Salvando…" : submitLabel}
      </Button>
    </form>
  );
}
