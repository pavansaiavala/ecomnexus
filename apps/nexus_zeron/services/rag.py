"""
RAG (Retrieval-Augmented Generation) pipeline using ChromaDB.

Stores embeddings of: order summaries, product descriptions,
reconciliation records, ticket resolutions, tenant policy documents.

When an operator asks Zeron a question, semantic search retrieves
relevant records. Llama3.1:8b synthesises a grounded answer.
"""

import logging

from django.conf import settings

logger = logging.getLogger(__name__)

COLLECTION_PREFIX = "nexus"


def _get_client():
    """Get ChromaDB client. Uses persistent storage."""
    import chromadb
    persist_dir = getattr(settings, 'CHROMADB_PERSIST_DIR', '/tmp/nexus_chromadb')
    return chromadb.PersistentClient(path=persist_dir)


def _get_collection(tenant_id: str, collection_type: str):
    """Get or create a tenant-scoped ChromaDB collection."""
    client = _get_client()
    name = f"{COLLECTION_PREFIX}_{tenant_id}_{collection_type}"
    # ChromaDB collection names max 63 chars
    name = name[:63]
    return client.get_or_create_collection(
        name=name,
        metadata={"hnsw:space": "cosine"},
    )


def _get_embeddings(texts: list[str]) -> list[list[float]]:
    """Generate embeddings using Ollama nomic-embed-text."""
    import requests
    base_url = getattr(settings, 'OLLAMA_BASE_URL', 'http://localhost:11434')
    embeddings = []
    for text in texts:
        try:
            resp = requests.post(
                f"{base_url}/api/embeddings",
                json={"model": "nomic-embed-text", "prompt": text},
                timeout=30,
            )
            resp.raise_for_status()
            embeddings.append(resp.json().get('embedding', []))
        except Exception as e:
            logger.error("Embedding failed: %s", e)
            embeddings.append([0.0] * 768)  # nomic-embed-text dim
    return embeddings


def index_documents(
    tenant_id: str,
    collection_type: str,
    documents: list[dict],
):
    """
    Index documents into ChromaDB.

    Each document: {"id": str, "text": str, "metadata": dict}
    """
    if not documents:
        return

    collection = _get_collection(tenant_id, collection_type)
    texts = [d['text'] for d in documents]
    ids = [d['id'] for d in documents]
    metadatas = [d.get('metadata', {}) for d in documents]

    embeddings = _get_embeddings(texts)

    collection.upsert(
        ids=ids,
        documents=texts,
        embeddings=embeddings,
        metadatas=metadatas,
    )
    logger.info(
        "Indexed %d documents into %s for tenant %s",
        len(documents), collection_type, tenant_id,
    )


def search(
    tenant_id: str,
    collection_type: str,
    query: str,
    n_results: int = 5,
) -> list[dict]:
    """
    Semantic search over a tenant's document collection.
    Returns list of {"id", "text", "metadata", "distance"}.
    """
    collection = _get_collection(tenant_id, collection_type)

    query_embedding = _get_embeddings([query])[0]

    results = collection.query(
        query_embeddings=[query_embedding],
        n_results=n_results,
    )

    docs = []
    if results and results.get('documents'):
        for i, doc_text in enumerate(results['documents'][0]):
            docs.append({
                'id': results['ids'][0][i] if results.get('ids') else '',
                'text': doc_text,
                'metadata': results['metadatas'][0][i] if results.get('metadatas') else {},
                'distance': results['distances'][0][i] if results.get('distances') else 0,
            })
    return docs


def ask_with_context(
    tenant_id: str,
    question: str,
    history: list[dict] | None = None,
    collection_types: list[str] | None = None,
    n_results: int = 5,
) -> dict:
    """
    Full RAG pipeline: search + synthesise answer.
    1. Search across specified collections
    2. Build context from results
    3. Call Llama3.1:8b to synthesise answer, preserving conversation history
    """
    if collection_types is None:
        collection_types = ['orders', 'products', 'tickets', 'policies']

    # Gather context from all collections
    all_context = []
    for ctype in collection_types:
        try:
            results = search(tenant_id, ctype, question, n_results=n_results)
            all_context.extend(results)
        except Exception as e:
            logger.warning("RAG search failed for %s: %s", ctype, e)

    # Sort by relevance (lowest distance first)
    all_context.sort(key=lambda x: x.get('distance', 999))
    top_context = all_context[:n_results]

    context_text = "\n\n".join(
        f"[{doc.get('metadata', {}).get('type', 'document')}] {doc['text']}"
        for doc in top_context
    )

    system_prompt = (
        "You are Zeron, an AI assistant for an e-commerce operations platform. "
        "Answer the user's question using ONLY the context provided below. "
        "If the context doesn't contain the answer, say so. "
        "Be concise and specific.\n\n"
        f"CONTEXT:\n{context_text}"
    )

    # Build message list: prior history + current question
    messages = list(history or [])
    messages.append({'role': 'user', 'content': question})

    from apps.nexus_zeron.services.router import call_ollama
    result = call_ollama(
        model='llama3.1:8b',
        system_prompt=system_prompt,
        user_input=question,
        messages=messages,
    )

    return {
        'answer': result.output if isinstance(result.output, str) else str(result.output),
        'sources': [
            {'id': d['id'], 'type': d.get('metadata', {}).get('type', '')}
            for d in top_context
        ],
        'context_used': len(top_context),
    }
