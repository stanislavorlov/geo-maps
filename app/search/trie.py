from typing import List


class TrieNode:
    def __init__(self):
        self.children = {}
        self.is_end = False

# ToDo: sql like 'B%'
class Trie:
    def __init__(self):
        self.root = TrieNode()

    def insert(self, word: str) -> None:
        node = self.root
        for char in word:
            if char not in node.children:
                node.children[char] = TrieNode()
            node = node.children[char]

        node.is_end = True

    def get_words_with_prefix(self, prefix: str) -> List[str]:
        def collect_words(trie_node: TrieNode, current_path: str, words: List[str]):
            if trie_node.is_end:
                words.append(current_path)

            for ch, child in trie_node.children.items():
                collect_words(child, current_path + ch, words)

        node = self.root
        for char in prefix:
            if char not in node.children:
                return []
            node = node.children[char]

        prefix_words = []
        collect_words(node, prefix, prefix_words)

        return prefix_words

def basic_test():
    trie = Trie()

    words = ["search", "sea", "shore", "complete", "company"]
    for word in words:
        trie.insert(word)

    sea_words = trie.get_words_with_prefix("com")
    print(sea_words)

basic_test()